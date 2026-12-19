// Eval for the plan stage: runs searchPlanPrompt on each labelled claim and checks the queries.
// --openalex also runs each query against OpenAlex (keyword search) and reports zero-hit queries. It needs --run.
// Usage (from server/): npx tsx evals/plan.ts [--dry-run | --run --max-usd <n> [--openalex]]
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { CapReached, EXPECTED_OUTPUT_TOKENS, SpendGuard, defaultDeps, finish, guardedCall, refuseOverwrite, saveOrFail, isTodoCase, loadDatasetFile, parseHarnessArgs, printDryRun, requirePriced, validateDataset, type HarnessDeps, type PlannedCall } from './shared.ts'
import { summarise } from './structure.ts'
import { searchPlanPrompt } from '../src/pipeline/prompts.ts'
import { extractJson } from '../src/pipeline/json.ts'
import { loadPipelineConfig } from '../src/pipeline/config.ts'
import { createJsonGet } from '../src/openalex/client.ts'
import { keywordSearch } from '../src/openalex/search.ts'
import { openAlexConfig } from '../src/openalex/config.ts'
import { subClaimsFrom, type Claim } from '../src/pipeline/claims.ts'

const STAGE = 'plan' as const

// Words that do not count as a shared key term. Short words are dropped by length, so this list is small.
const STOPWORDS = new Set(['about', 'also', 'because', 'been', 'being', 'does', 'from', 'have', 'into', 'more', 'than', 'that', 'their', 'there', 'these', 'they', 'this', 'those', 'what', 'when', 'where', 'which', 'will', 'with', 'would', 'should', 'could', 'such'])

function words(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9]+/g) ?? []
}

// Key terms of a claim: lowercased words of four letters or more, minus the stopwords.
export function keyTerms(text: string): Set<string> {
  return new Set(words(text).filter((w) => w.length >= 4 && !STOPWORDS.has(w)))
}

// The entries of a plan reply's searches array, one per entry, or undefined when the reply is not JSON with one.
// An entry that is not a string, or is blank, is null: it is kept, so it counts toward the query count and fails it.
export function queriesFrom(text: string): (string | null)[] | undefined {
  try {
    const data = extractJson(text) as { searches?: unknown }
    if (!Array.isArray(data.searches)) return undefined
    return data.searches.map((s) => {
      const q = (s as { query?: unknown } | null)?.query
      return typeof q === 'string' && q.trim() ? q.trim() : null
    })
  } catch {
    return undefined
  }
}

// The key terms of a case, or undefined when it has none labelled (absent, TODO, or a list holding TODO).
export function labelledKeyTerms(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.includes('TODO')) return undefined
  return value.filter((t): t is string => typeof t === 'string')
}

// Key-term check: a query passes if it contains at least one key term, case-insensitively as a substring.
// Reported on its own; it is skipped, and says so, when the case has no key terms.
export function checkKeyTerms(queries: string[] | undefined, keyTerms: string[] | undefined) {
  if (queries === undefined) return { skipped: true as const, reason: 'the reply is not JSON with a searches array, so there are no queries to check' }
  if (keyTerms === undefined) return { skipped: true as const, reason: 'no key_terms in this case' }
  // Terms are trimmed before matching, as validation trims them for the emptiness check.
  const terms = keyTerms.map((t) => t.trim().toLowerCase())
  const failingQueries = queries.filter((q) => !terms.some((t) => q.toLowerCase().includes(t)))
  return {
    skipped: false as const,
    queriesPassing: queries.length - failingQueries.length,
    queriesFailing: failingQueries.length,
    failingQueries,
  }
}

// Checks a plan reply: query count in the labelled range, and each query shares a key term with its claim.
export function checkPlanQueries(queries: (string | null)[] | undefined, claim: Claim, min: number, max: number) {
  const terms = keyTerms(claim.text)
  // Every entry counts, including invalid ones (null); an invalid entry also fails the count check.
  const invalidQueries = (queries ?? []).filter((q) => q === null).length
  const perQuery = (queries ?? []).map((query) =>
    query === null ? { query: null, sharesKeyTerm: false } : { query, sharesKeyTerm: words(query).some((w) => terms.has(w)) },
  )
  const queryCount = queries?.length ?? 0
  const countOk = queries !== undefined && queryCount >= min && queryCount <= max && invalidQueries === 0
  return {
    json: queries !== undefined,
    queryCount,
    invalidQueries,
    countOk,
    queries: perQuery,
    ok: queries !== undefined && countOk && perQuery.every((q) => q.sharesKeyTerm),
  }
}

export async function main(argv: string[] = process.argv.slice(2), overrides: Partial<HarnessDeps> = {}): Promise<number> {
  const deps = defaultDeps(overrides)
  const parsed = parseHarnessArgs(argv)
  if (!parsed.ok) return fail(deps, parsed.message)
  const { args } = parsed
  if (args.configs.length) return fail(deps, '--config applies to select only')
  if (args.caseIds.length) return fail(deps, '--case applies to select only')
  if (args.run) {
    const refused = refuseOverwrite(deps, STAGE)
    if (refused !== undefined) return refused
  }

  let cfg
  let dataset
  try {
    cfg = loadPipelineConfig(deps.env).plan
    requirePriced('PIPELINE_PLAN_MODEL', cfg.model)
    dataset = deps.dataset ? validateDataset(deps.dataset(STAGE), STAGE) : loadDatasetFile(STAGE)
  } catch (error) {
    return fail(deps, error instanceof Error ? error.message : String(error))
  }

  const cases = dataset.cases.filter((c) => !isTodoCase(c, STAGE))
  const claimOf = (c: Record<string, unknown>) => c.claim as Claim
  const planned: PlannedCall[] = cases.map((c) => ({
    caseId: String(c.id),
    label: STAGE,
    model: cfg.model,
    // The same normalised sub-claims the pipeline sends: trimmed, non-blank, de-duplicated, at most 8.
    prompt: searchPlanPrompt(claimOf(c), subClaimsFrom(claimOf(c).sub_claims).join('; ')),
    outputTokens: EXPECTED_OUTPUT_TOKENS.plan,
  }))
  const skipped = dataset.cases.length - cases.length
  if (!args.run) {
    printDryRun(STAGE, planned, { skipped }, args, deps)
    if (args.openalex) deps.out('openalex: skipped in a dry run; with --run it queries OpenAlex (no model call, no USD cost)')
    return 0
  }

  const call = deps.makeCall(STAGE, cfg)
  const guard = new SpendGuard(args.maxUsd ?? 0)
  const get = deps.openAlexGet ?? createJsonGet()
  const oaConfig = openAlexConfig(deps.env)
  const results: Record<string, unknown>[] = []
  let stopped = false
  for (const [i, c] of cases.entries()) {
    try {
      const reply = await guardedCall(guard, call, cfg.model, planned[i].prompt, planned[i].outputTokens)
      const queries = queriesFrom(reply)
      // The key-term check is its own field. It does not change ok, which is the query-count and claim-term result.
      const row: Record<string, unknown> = {
        id: c.id,
        ...checkPlanQueries(queries, claimOf(c), Number(c.min_queries), Number(c.max_queries)),
        keyTermCheck: checkKeyTerms(queries?.filter((q): q is string => q !== null), labelledKeyTerms(c.key_terms)),
      }
      if (args.openalex && queries) row.openalex = await hitCounts(queries.filter((q): q is string => q !== null), get, oaConfig)
      results.push(row)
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

// Runs each query as an OpenAlex keyword search. A failed search is recorded, and the run goes on.
async function hitCounts(queries: string[], get: NonNullable<HarnessDeps['openAlexGet']>, config: ReturnType<typeof openAlexConfig>) {
  return Promise.all(
    queries.map(async (query) => {
      try {
        const works = await keywordSearch(get, config, query)
        return { query, hits: works.length, zeroHits: works.length === 0 }
      } catch (error) {
        return { query, error: error instanceof Error ? error.message : String(error), zeroHits: false }
      }
    }),
  )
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
