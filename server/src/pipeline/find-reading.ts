// Find reading: plan searches, retrieve from OpenAlex (through the injected search), de-duplicate, select.
import type { Claim } from './claims.ts'
import { extractJson } from './json.ts'
import { searchPlanPrompt, selectPrompt } from './prompts.ts'
import type { Call, StageSource } from './stage.ts'

// One OpenAlex record, in the shape the prototype's fromOpenAlex produced.
export type Work = {
  type: string
  title: string
  authors: string
  year: string
  venue: string
  citations: number | null
  abstract: string
  url: string
  doi: string
  accessLabel: string
  // The OpenAlex work id (W...), kept so a stored candidate can link to its work row.
  openalexId: string
}

export type Candidate = Work & { id: string }

export type SearchMode = 'keyword' | 'semantic'
// The name a failed OpenAlex call is logged under. It is the mode, except for the claim-level search, which is named apart.
export type SearchOperation = SearchMode | 'claimSemantic'
export type Search = (query: string, mode: SearchMode, fromYear?: number, operation?: SearchOperation) => Promise<Work[]>

// The stages of a find-reading run, in order. onStage reports each one as it starts.
export type ReadingStage = 'planning' | 'searching' | 'selection'

export type ReadingDeps = { plan: Call; select: Call; search: Search; onStage?: (stage: ReadingStage) => void }

export type Reading = {
  queries: string[]
  candidates: Candidate[]
  selected: { item: Candidate; why: string }[]
  fallbackSearches: string[]
}

// Where each model reply of a reading came from. select is null when there were no candidates to select from.
export type ReadingStages = { plan: StageSource; select: StageSource | null }

export type StagedReading = Reading & { stages: ReadingStages }

const MAX_QUERIES = 3
const MAX_CANDIDATES = 25
const MAX_SELECTED = 5
const MAX_FALLBACK = 3

// Lowercase, non-alphanumerics to one space, trimmed.
function normalisedTitle(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function queriesFrom(items: unknown, limit: number): string[] {
  return (Array.isArray(items) ? items : [])
    .map((s: { query?: unknown } | null) => String(s?.query || '').trim())
    .filter(Boolean)
    .slice(0, limit)
}

// The claim's sub-claim wording as one string, as the prompts and the claim search show it.
function subClaimsText(claim: Claim): string {
  return claim.sub_claims.join('; ')
}

export async function planSearches(claim: Claim, deps: { call: Call }): Promise<{ queries: string[]; source: StageSource }> {
  const { text, cached, calledAt } = await deps.call(searchPlanPrompt(claim, subClaimsText(claim)))
  const queries = queriesFrom((extractJson(text) as { searches?: unknown }).searches, MAX_QUERIES)
  if (!queries.length) throw new Error('no search terms came back')
  return { queries, source: { cached, calledAt } }
}

// Keyword first. If it finds fewer than two records, add a meaning-based search on the same query.
async function retrieve(query: string, fromYear: number | undefined, search: Search): Promise<Work[]> {
  const keyword = await search(query, 'keyword', fromYear)
  if (keyword.length >= 2) return keyword
  return [...keyword, ...(await search(query, 'semantic', fromYear))]
}

export function dedupe(items: Work[]): Candidate[] {
  const seen = new Map<string, Work>()
  for (const item of items) {
    if (typeof item.title !== 'string' || !item.title.trim()) continue
    const key = `${normalisedTitle(item.title)}|${item.year}`
    if (!seen.has(key)) seen.set(key, item)
  }
  return [...seen.values()]
    .slice(0, MAX_CANDIDATES)
    .map((item, i) => ({ ...item, id: `k${i + 1}` }))
}

export async function selectCandidates(
  claim: Claim,
  candidates: Candidate[],
  deps: { call: Call },
): Promise<{ selected: { item: Candidate; why: string }[]; fallbackSearches: string[]; source: StageSource }> {
  const { text, cached, calledAt } = await deps.call(selectPrompt(claim, candidates))
  const data = extractJson(text) as { selected?: unknown; fallback_searches?: unknown }
  const byId = new Map(candidates.map((c) => [c.id, c]))

  const selected = (Array.isArray(data.selected) ? data.selected : [])
    .flatMap((s: { candidate_id?: unknown; why?: unknown } | null) => {
      const item = byId.get(String(s?.candidate_id))
      return item ? [{ item, why: String(s?.why || '') }] : []
    })
    .slice(0, MAX_SELECTED)

  return { selected, fallbackSearches: queriesFrom(data.fallback_searches, MAX_FALLBACK), source: { cached, calledAt } }
}

// Find reading for one claim. Its sub-claim wording goes into the plan prompt and the claim search, as it did when sub-claims were separate.
// The reading carries the source of each model reply it used, so the stored run can say which replies came from the cache.
export async function findReading(claim: Claim, deps: ReadingDeps): Promise<StagedReading> {
  deps.onStage?.('planning')
  const planned = await planSearches(claim, { call: deps.plan })
  const queries = planned.queries
  const fromYear = claim.recency === 'recent' ? new Date().getFullYear() - 5 : undefined

  deps.onStage?.('searching')
  const perQuery = await Promise.all(queries.map((q) => retrieve(q, fromYear, deps.search)))
  const byClaim = await deps.search([claim.text, subClaimsText(claim)].filter(Boolean).join('. '), 'semantic', fromYear, 'claimSemantic')
  const candidates = dedupe([...perQuery.flat(), ...byClaim])

  if (!candidates.length) {
    return { queries, candidates, selected: [], fallbackSearches: queries, stages: { plan: planned.source, select: null } }
  }

  deps.onStage?.('selection')
  const chosen = await selectCandidates(claim, candidates, { call: deps.select })
  return {
    queries,
    candidates,
    selected: chosen.selected,
    fallbackSearches: chosen.fallbackSearches,
    stages: { plan: planned.source, select: chosen.source },
  }
}
