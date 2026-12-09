import { type JsonGet, type Query, OpenAlexError } from './client.ts'
import type { OpenAlexConfig } from './config.ts'
import { dedupe, parseWork, type Work } from './work.ts'

export const PER_PAGE = 25
export const SELECT_FIELDS =
  'id,doi,title,display_name,publication_year,authorships,primary_location,cited_by_count,open_access,abstract_inverted_index'

export type Recency = 'recent' | 'foundational' | 'either'

export type SearchClaim = {
  text: string
  subClaims: string[]
  recency: Recency
}

export type Stage = 'keyword' | 'semantic' | 'claimSemantic'

export type SearchError = {
  stage: Stage
  query: string
  error: OpenAlexError
}

export type ReadingResult = {
  works: Work[]
  errors: SearchError[]
}

export function currentYear(): number {
  return new Date().getUTCFullYear()
}

function requestQuery(
  config: OpenAlexConfig,
  searchKey: string,
  query: string,
  fromYear: number | undefined,
): Query {
  const params: Array<[string, string]> = [
    [searchKey, query],
    ['per_page', String(PER_PAGE)],
    ['select', SELECT_FIELDS],
  ]
  if (fromYear !== undefined) params.push(['filter', `from_publication_date:${fromYear}-01-01`])
  if (config.mailto) params.push(['mailto', config.mailto])
  if (config.apiKey) params.push(['api_key', config.apiKey])
  return params
}

async function searchWorks(
  get: JsonGet,
  config: OpenAlexConfig,
  searchKey: string,
  query: string,
  fromYear: number | undefined,
): Promise<Work[]> {
  const url = `${config.baseUrl.replace(/\/+$/, '')}/works`
  const body = await get(url, requestQuery(config, searchKey, query, fromYear))
  const results = typeof body === 'object' && body !== null ? (body as { results?: unknown }).results : undefined
  if (!Array.isArray(results)) {
    throw new OpenAlexError('parse', 'response has no results array')
  }
  return results.flatMap((item) => {
    const work = parseWork(item)
    return work === undefined ? [] : [work]
  })
}

export function keywordSearch(get: JsonGet, config: OpenAlexConfig, query: string, fromYear?: number) {
  return searchWorks(get, config, 'search', query, fromYear)
}

export function semanticSearch(get: JsonGet, config: OpenAlexConfig, query: string, fromYear?: number) {
  return searchWorks(get, config, 'search.semantic', query, fromYear)
}

/**
 * Runs keyword search, falls back to semantic search when keyword finds fewer than two records,
 * then runs one semantic search over the claim plus its sub-claims. Errors are collected, not
 * thrown, so one failing search does not end the run.
 */
export async function findReading(
  get: JsonGet,
  config: OpenAlexConfig,
  claim: SearchClaim,
  year: number,
): Promise<ReadingResult> {
  const fromYear = claim.recency === 'recent' ? year - 5 : undefined
  const works: Work[] = []
  const errors: SearchError[] = []

  let keywordCount = 0
  try {
    const found = await keywordSearch(get, config, claim.text, fromYear)
    works.push(...found)
    keywordCount = found.length
  } catch (error) {
    errors.push({ stage: 'keyword', query: claim.text, error: asOpenAlexError(error) })
  }

  if (keywordCount < 2) {
    try {
      works.push(...(await semanticSearch(get, config, claim.text, fromYear)))
    } catch (error) {
      errors.push({ stage: 'semantic', query: claim.text, error: asOpenAlexError(error) })
    }
  }

  const claimQuery = [claim.text, ...claim.subClaims].join(' ')
  try {
    works.push(...(await semanticSearch(get, config, claimQuery, fromYear)))
  } catch (error) {
    errors.push({ stage: 'claimSemantic', query: claimQuery, error: asOpenAlexError(error) })
  }

  return { works: dedupe(works), errors }
}

function asOpenAlexError(error: unknown): OpenAlexError {
  return error instanceof OpenAlexError ? error : new OpenAlexError('transport', String(error))
}
