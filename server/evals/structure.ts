// Eval for the structure stage: runs structurePrompt on each labelled case and checks the reply.
// Usage (from server/): npx tsx evals/structure.ts [--dry-run | --run --max-usd <n>]
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { EVIDENCE, structurePrompt } from '../src/pipeline/prompts.ts'
import { extractJson } from '../src/pipeline/json.ts'
import { loadPipelineConfig } from '../src/pipeline/config.ts'
import {
  CapReached,
  EXPECTED_OUTPUT_TOKENS,
  SpendGuard,
  defaultDeps,
  finish,
  guardedCall,
  refuseOverwrite,
  saveOrFail,
  isTodoCase,
  loadDatasetFile,
  parseHarnessArgs,
  printDryRun,
  requirePriced,
  validateDataset,
  type HarnessDeps,
  type PlannedCall,
} from './shared.ts'

const STAGE = 'structure' as const

// Checks a structure reply: valid JSON, a claims array of the labelled size, and evidence labels from the allowed set.
export function checkStructureReply(text: string, min: number, max: number) {
  let claims: unknown[] | undefined
  let json = true
  try {
    const data = extractJson(text) as { claims?: unknown }
    claims = Array.isArray(data.claims) ? data.claims : undefined
  } catch {
    json = false
  }
  const allowed = Object.keys(EVIDENCE)
  const badEvidence = (claims ?? []).flatMap((c) => {
    const evidence = (c as { evidence?: unknown } | null)?.evidence
    return typeof evidence === 'string' && allowed.includes(evidence) ? [] : [String(evidence)]
  })
  const count = claims?.length ?? 0
  const countOk = count >= min && count <= max
  return { json, claimCount: count, countOk, badEvidence, ok: json && claims !== undefined && countOk && badEvidence.length === 0 }
}

export function summarise(results: Record<string, unknown>[]): { cases: number; passed: number } {
  return { cases: results.length, passed: results.filter((r) => r.ok === true).length }
}

export async function main(argv: string[] = process.argv.slice(2), overrides: Partial<HarnessDeps> = {}): Promise<number> {
  const deps = defaultDeps(overrides)
  const parsed = parseHarnessArgs(argv)
  if (!parsed.ok) return fail(deps, parsed.message)
  const { args } = parsed
  if (args.configs.length) return fail(deps, '--config applies to select only')
  if (args.caseIds.length) return fail(deps, '--case applies to select only')
  if (args.openalex) return fail(deps, '--openalex applies to plan only')
  if (args.run) {
    const refused = refuseOverwrite(deps, STAGE)
    if (refused !== undefined) return refused
  }

  let cfg
  let dataset
  try {
    cfg = loadPipelineConfig(deps.env).structure
    requirePriced('PIPELINE_STRUCTURE_MODEL', cfg.model)
    dataset = deps.dataset ? validateDataset(deps.dataset(STAGE), STAGE) : loadDatasetFile(STAGE)
  } catch (error) {
    return fail(deps, error instanceof Error ? error.message : String(error))
  }

  const cases = dataset.cases.filter((c) => !isTodoCase(c, STAGE))
  const planned: PlannedCall[] = cases.map((c) => ({
    caseId: String(c.id),
    label: STAGE,
    model: cfg.model,
    prompt: structurePrompt(String(c.text)),
    outputTokens: EXPECTED_OUTPUT_TOKENS.structure,
  }))
  const skipped = dataset.cases.length - cases.length
  if (!args.run) {
    printDryRun(STAGE, planned, { skipped }, args, deps)
    return 0
  }

  const call = deps.makeCall(STAGE, cfg)
  const guard = new SpendGuard(args.maxUsd ?? 0)
  const results: Record<string, unknown>[] = []
  let stopped = false
  for (const [i, c] of cases.entries()) {
    try {
      const reply = await guardedCall(guard, call, cfg.model, planned[i].prompt, planned[i].outputTokens)
      // expected_evidence is echoed for a reader; it is not scored here.
      results.push({ id: c.id, expected_evidence: c.expected_evidence ?? null, ...checkStructureReply(reply, Number(c.min_claims), Number(c.max_claims)) })
    } catch (error) {
      if (error instanceof CapReached) {
        stopped = true
        break
      }
      results.push({ id: c.id, ok: false, error: error instanceof Error ? error.message : String(error) })
    }
    // Saved after every completed call, so the file on disk always holds the calls made so far.
    const failed = saveOrFail(deps, { stage: STAGE, cfg, guard, stopped: false, results, maxUsd: args.maxUsd ?? 0, summary: summarise(results) })
    if (failed !== undefined) return failed
  }
  return finish(deps, { stage: STAGE, cfg, guard, stopped, results, maxUsd: args.maxUsd ?? 0, summary: summarise(results) })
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
