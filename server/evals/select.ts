// Eval for the select stage: runs selectPrompt on each labelled claim for each configuration and scores the picks
// against the labelled relevant ids. The judge grades the justifications only where configurations disagree.
// Usage (from server/): npx tsx evals/select.ts [--dry-run | --run --max-usd <n>] [--config provider:model:effort ...]
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { selectPrompt } from '../src/pipeline/prompts.ts'
import { extractJson } from '../src/pipeline/json.ts'
import type { Claim } from '../src/pipeline/claims.ts'
import type { Candidate } from '../src/pipeline/find-reading.ts'
import type { StageConfig } from '../src/pipeline/config.ts'
import { JUDGE_EFFORT, JUDGE_MODEL, judgeJustifications, judgePrompt, type JudgeVerdict } from './judge.ts'
import {
  CapReached,
  EXPECTED_OUTPUT_TOKENS,
  SpendGuard,
  defaultDeps,
  finish,
  guardedCall,
  saveRun,
  refuseOverwrite,
  ResultsWriteError,
  WRITE_FAILED,
  isTodoCase,
  loadDatasetFile,
  parseHarnessArgs,
  printDryRun,
  selectConfigs,
  validateDataset,
  type HarnessDeps,
  type ModelCall,
  type PlannedCall,
} from './shared.ts'

const STAGE = 'select' as const

// The judge sees at most this many characters of each justification. The dry run sizes the judge input with the same
// limit, so its estimate is never below the real call.
export const JUSTIFICATION_CHARS = 300

type Picks = { selected: { id: string; why: string }[]; invalidIds: string[] }

// Reads a select reply: the picks, keeping only ids that were in the candidate list (each once), and the ids that were not.
export function parsePicks(text: string, candidateIds: Set<string>): Picks {
  const data = extractJson(text) as { selected?: unknown }
  const list = Array.isArray(data.selected) ? data.selected : []
  const selected: { id: string; why: string }[] = []
  const invalidIds: string[] = []
  for (const s of list) {
    const item = (s ?? {}) as { candidate_id?: unknown; why?: unknown }
    // Only a string id can name a candidate. Any other value is reported as it was sent and matches nothing.
    const raw = item.candidate_id
    if (typeof raw !== 'string' || !candidateIds.has(raw)) {
      invalidIds.push(typeof raw === 'string' ? raw : (JSON.stringify(raw) ?? 'missing'))
    } else if (!selected.some((p) => p.id === raw)) {
      selected.push({ id: raw, why: String(item.why ?? '') })
    }
  }
  return { selected, invalidIds }
}

// A candidate counts as relevant for recall and precision at this grade or above.
export const RELEVANT_AT = 0.5

export type Score = { recall: number | null; precision: number | null; ndcg: number | null }

/**
 * Scores one configuration's picks, in the order the model returned them (the order is its ranking).
 * Recall: share of the candidates graded RELEVANT_AT or above that were picked. Precision: share of the picks
 * graded RELEVANT_AT or above. nDCG: DCG of the picks with gain = grade and discount log2(rank+1), over the ideal
 * DCG: every candidate sorted by grade, in the same order, over all candidates.
 * Null where a denominator is zero: recall with nothing relevant, precision with no picks, nDCG with no grade above 0.
 */
export function score(picked: string[], relevance: Record<string, number>, candidateIds: string[]): Score {
  const relevant = new Set(Object.keys(relevance).filter((id) => (relevance[id] ?? 0) >= RELEVANT_AT))
  // A repeated pick counts once, so no measure can exceed 1 for a duplicated list.
  const unique = [...new Set(picked)]
  const hits = unique.filter((id) => relevant.has(id)).length
  return {
    recall: relevant.size ? hits / relevant.size : null,
    precision: unique.length ? hits / unique.length : null,
    ndcg: ndcg(unique, relevance, candidateIds),
  }
}

// DCG of the picks in pick order, gain = grade, over the ideal DCG of every candidate sorted by grade (a candidate not in the map is 0).
// Picking one of three relevant candidates therefore scores well below 1.
function ndcg(picked: string[], relevance: Record<string, number>, candidateIds: string[]): number | null {
  const gain = (id: string) => relevance[id] ?? 0
  const discounted = (grades: number[]) => grades.reduce((sum, g, i) => sum + g / Math.log2(i + 2), 0)
  const dcg = discounted(picked.map(gain))
  const idcg = discounted(candidateIds.map(gain).sort((a, b) => b - a))
  return idcg > 0 ? dcg / idcg : null
}

export function sameSet(a: string[], b: string[]): boolean {
  const x = [...new Set(a)].sort()
  const y = [...new Set(b)].sort()
  return x.length === y.length && x.every((id, i) => id === y[i])
}

// The dry run's judge prompt: every candidate picked, each justification at the full limit. No real run can send more.
export function worstCaseJudgePrompt(claimText: string, candidates: Candidate[]): string {
  return judgePrompt(claimText, candidates.map(() => 'x'.repeat(JUSTIFICATION_CHARS)))
}

function candidatesOf(c: Record<string, unknown>): Candidate[] {
  return c.candidates as Candidate[]
}

export async function main(argv: string[] = process.argv.slice(2), overrides: Partial<HarnessDeps> = {}): Promise<number> {
  const deps = defaultDeps(overrides)
  const parsed = parseHarnessArgs(argv)
  if (!parsed.ok) return fail(deps, parsed.message)
  const { args } = parsed
  if (args.openalex) return fail(deps, '--openalex applies to plan only')
  if (args.run) {
    const refused = refuseOverwrite(deps, STAGE)
    if (refused !== undefined) return refused
  }

  let configs: StageConfig[]
  let dataset
  try {
    configs = selectConfigs(deps.env, args.configs, args.noBaseline)
    dataset = deps.dataset ? validateDataset(deps.dataset(STAGE), STAGE) : loadDatasetFile(STAGE)
  } catch (error) {
    return fail(deps, error instanceof Error ? error.message : String(error))
  }

  const real = dataset.cases.filter((c) => !isTodoCase(c, STAGE))
  const skipped = dataset.cases.length - real.length
  // --case <id> (repeatable) runs only the named cases. An id that is not in the dataset is an error, not a silent skip.
  const known = new Set(real.map((c) => c.id))
  const unknown = args.caseIds.filter((id) => !known.has(id))
  if (unknown.length) return fail(deps, `--case: no case ${unknown.join(', ')} in the select dataset`)
  const cases = args.caseIds.length ? real.filter((c) => args.caseIds.includes(String(c.id))) : real
  const planned: PlannedCall[] = []
  for (const c of cases) {
    const claim = c.claim as Claim
    const candidates = candidatesOf(c)
    for (const cfg of configs) {
      planned.push({ caseId: String(c.id), label: `select ${cfg.effort}`, model: cfg.model, prompt: selectPrompt(claim, candidates), outputTokens: EXPECTED_OUTPUT_TOKENS.select })
    }
    // Worst case: every configuration's justification is judged. The judge runs only where the picks disagree.
    if (configs.length > 1) {
      for (let i = 0; i < configs.length; i++) {
        planned.push({
          caseId: String(c.id),
          label: 'judge',
          model: JUDGE_MODEL,
          prompt: worstCaseJudgePrompt(claim.text, candidates),
          outputTokens: EXPECTED_OUTPUT_TOKENS.judge,
          worstCase: true,
        })
      }
    }
  }
  if (!args.run) {
    printDryRun(STAGE, planned, { skipped }, args, deps)
    return 0
  }

  const guard = new SpendGuard(args.maxUsd ?? 0)
  const calls = configs.map((cfg) => ({ cfg, call: deps.makeCall(STAGE, cfg) }))
  const judgeCall: ModelCall = deps.makeCall(STAGE, { model: JUDGE_MODEL, effort: JUDGE_EFFORT })
  const results: Record<string, unknown>[] = []
  // Writes the results file with the completed cases, plus an in-progress case if one is given.
  const flush = (partial?: Record<string, unknown>) =>
    saveRun(deps, {
      stage: STAGE,
      cfg: configs,
      guard,
      stopped: false,
      results: partial ? [...results, partial] : results,
      maxUsd: args.maxUsd ?? 0,
      summary: summarise(partial ? [...results, partial] : results, configs),
    })
  let stopped = false
  try {
    for (const c of cases) {
      const claim = c.claim as Claim
      const candidates = candidatesOf(c)
      const ids = new Set(candidates.map((x) => x.id))
      const relevance = (c.relevance as Record<string, number>) ?? {}
      const candidateIds = candidates.map((x) => x.id)
      const perConfig: Record<string, unknown>[] = []
      const picksByRow: (Picks | undefined)[] = []
      try {
        for (const { cfg, call } of calls) {
          try {
            const reply = await guardedCall(guard, call, cfg.model, selectPrompt(claim, candidates), EXPECTED_OUTPUT_TOKENS.select)
            const picks = parsePicks(reply, ids)
            const pickedIds = picks.selected.map((p) => p.id)
            perConfig.push({ model: cfg.model, effort: cfg.effort, selected: pickedIds, invalidIds: picks.invalidIds, ...score(pickedIds, relevance, candidateIds) })
            picksByRow.push(picks)
          } catch (error) {
            if (error instanceof CapReached) throw error
            perConfig.push({ model: cfg.model, effort: cfg.effort, error: error instanceof Error ? error.message : String(error) })
            picksByRow.push(undefined)
          }
          // Saved after each configuration's call, with this case as incomplete until it finishes.
          flush({ id: c.id, agree: false, incomplete: true, configs: perConfig })
        }
        // A configuration whose call failed is not a disagreement: the case is errored and left out of the agreement rate.
        const errored = perConfig.some((row) => row.error !== undefined)
        const allPicked = perConfig.every((row) => Array.isArray(row.selected))
        const agree = allPicked && perConfig.every((row) => sameSet(row.selected as string[], perConfig[0].selected as string[]))
        if (!agree && !errored && calls.length > 1) {
          for (const [i, row] of perConfig.entries()) {
            const picks = picksByRow[i]
            if (!picks?.selected.length) continue
            try {
              const verdict: JudgeVerdict = await judgeJustifications(
                claim.text,
                picks.selected.map((p) => p.why.slice(0, JUSTIFICATION_CHARS)),
                (p) => guardedCall(guard, judgeCall, JUDGE_MODEL, p, EXPECTED_OUTPUT_TOKENS.judge),
              )
              row.judge = verdict
            } catch (error) {
              if (error instanceof CapReached) throw error
              row.judge = `judge failed: ${error instanceof Error ? error.message : String(error)}`
            }
            flush({ id: c.id, agree: false, incomplete: true, configs: perConfig })
          }
        }
        results.push({ id: c.id, agree, errored, configs: perConfig })
        flush()
      } catch (error) {
        if (error instanceof ResultsWriteError) throw error
        if (error instanceof CapReached) {
          // Keep the configurations of this case that finished before the cap, so their spend is not lost from the record.
          results.push({ id: c.id, agree: false, incomplete: true, configs: perConfig })
          stopped = true
          break
        }
        results.push({ id: c.id, errored: true, error: error instanceof Error ? error.message : String(error) })
      }
    }
  } catch (error) {
    if (error instanceof ResultsWriteError) {
      deps.err(error.message)
      return WRITE_FAILED
    }
    throw error
  }
  return finish(deps, { stage: STAGE, cfg: configs, guard, stopped, results, maxUsd: args.maxUsd ?? 0, summary: summarise(results, configs) })
}

// Mean recall and precision per configuration, the agreement rate, and the mean judge score where the judge ran.
export function summarise(results: Record<string, unknown>[], configs: StageConfig[]) {
  const perConfig = configs.map((cfg, index) => {
    // A case cut short by the cap may have fewer rows than configurations, so a missing row is skipped.
    const rows = results.flatMap((r) => {
      const row = Array.isArray(r.configs) ? (r.configs as Record<string, unknown>[])[index] : undefined
      return row ? [row] : []
    })
    const mean = (key: string) => {
      const values = rows.map((row) => row[key]).filter((v): v is number => typeof v === 'number')
      return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
    }
    const judged = rows.flatMap((row) => (typeof row.judge === 'object' && row.judge !== null ? [(row.judge as JudgeVerdict).score] : []))
    return {
      model: cfg.model,
      effort: cfg.effort,
      recall: mean('recall'),
      precision: mean('precision'),
      ndcg: mean('ndcg'),
      judgeMeanScore: judged.length ? judged.reduce((a, b) => a + b, 0) / judged.length : null,
    }
  })
  // A case cut short by the cap is not finished, so it is left out of the agreement rate and counted apart.
  const finished = results.filter((r) => r.incomplete !== true && r.errored !== true)
  const agreed = finished.filter((r) => r.agree === true).length
  return {
    cases: finished.length,
    agreed,
    // Agreement needs two or more configurations to compare. With one, there is nothing to agree with, so the rate is null.
    agreementRate: configs.length > 1 && finished.length ? agreed / finished.length : null,
    incomplete: results.filter((r) => r.incomplete === true).length,
    errored: results.filter((r) => r.errored === true).length,
    perConfig,
  }
}

function fail(deps: HarnessDeps, message: string): number {
  deps.err(message)
  return 2
}

if (import.meta.url === pathToFileURL(path.resolve(process.argv[1] ?? '')).href) {
  main().then((code) => {
    process.exitCode = code
  })
}
