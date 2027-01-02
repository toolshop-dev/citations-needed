import { describe, expect, it } from 'vitest'
import { openAlexConfig } from '../src/openalex/config.ts'
import { OpenAlexError, type JsonGet } from '../src/openalex/client.ts'
import { findReading, type SearchClaim } from '../src/openalex/search.ts'

type Query = Array<[string, string]>

function fakeGet(respond: (query: Query) => unknown) {
  const calls: Query[] = []
  const get: JsonGet = async (_url, query) => {
    const copy: Query = query.map(([name, value]) => [name, value] as [string, string])
    calls.push(copy)
    return respond(copy)
  }
  return { get, calls }
}

function param(query: Query, key: string): string | undefined {
  return query.find(([name]) => name === key)?.[1]
}

function textsFor(calls: Query[], key: string): string[] {
  return calls.flatMap((call) => {
    const value = param(call, key)
    return value === undefined ? [] : [value]
  })
}

function results(titles: string[]) {
  return { results: titles.map((title) => ({ title, publication_year: 2020 })) }
}

function dated(title: string, publicationYear: number) {
  return { title, publication_year: publicationYear }
}

function undatedWork(title: string) {
  return { title, publication_year: null }
}

const config = openAlexConfig({ OPENALEX_MAILTO: 'pool@example.test', OPENALEX_API_KEY: 'test-key' })
const noConfig = openAlexConfig({})

function claim(text: string, subClaims: string[], recency: SearchClaim['recency']): SearchClaim {
  return { text, subClaims, recency }
}

describe('OpenAlex search', () => {
  it('keywordThenSemanticFallbackUnderTwo', async () => {
    const { get, calls } = fakeGet((query) =>
      param(query, 'search') !== undefined ? results(['Only one']) : results(['Semantic A', 'Semantic B']),
    )
    const found = await findReading(get, config, claim('solar panels efficiency', ['panel degradation'], 'either'), 2026)
    expect(textsFor(calls, 'search.semantic')).toContain('solar panels efficiency')
    expect(found.works).toHaveLength(3)
    expect(found.errors).toEqual([])
  })

  it('noSemanticCallWhenKeywordHasTwoOrMore', async () => {
    const { get, calls } = fakeGet((query) =>
      param(query, 'search') !== undefined ? results(['First', 'Second']) : results([]),
    )
    await findReading(get, config, claim('solar panels efficiency', ['panel degradation'], 'either'), 2026)
    expect(textsFor(calls, 'search.semantic')).not.toContain('solar panels efficiency')
  })

  it('claimSemanticSearchUsesClaimAndSubclaims', async () => {
    const { get, calls } = fakeGet((query) =>
      param(query, 'search') !== undefined ? results(['First', 'Second']) : results([]),
    )
    await findReading(get, config, claim('A', ['B', 'C'], 'either'), 2026)
    expect(textsFor(calls, 'search.semantic')).toEqual(['A B C'])
  })

  it('recentKeywordFiltersFromYearToCurrentMinusFive', async () => {
    const recent = fakeGet(() => results([]))
    await findReading(recent.get, config, claim('A', ['B'], 'recent'), 2026)
    const keyword = recent.calls.filter((call) => param(call, 'search') !== undefined)
    expect(keyword).toHaveLength(1)
    for (const call of keyword) expect(param(call, 'filter')).toBe('from_publication_date:2021-01-01')
  })

  it('recentSemanticSendsNoDateFilter', async () => {
    const recent = fakeGet(() => results([]))
    await findReading(recent.get, config, claim('A', ['B'], 'recent'), 2026)
    const semantic = recent.calls.filter((call) => param(call, 'search.semantic') !== undefined)
    expect(semantic).toHaveLength(2)
    for (const call of semantic) expect(param(call, 'filter'), param(call, 'search.semantic')).toBeUndefined()
  })

  it('recentSemanticKeepsWorksFromFromYearOnward', async () => {
    const { get } = fakeGet((query) =>
      param(query, 'search') !== undefined
        ? results([])
        : { results: [dated('Old study', 2019), dated('Five years back', 2021), dated('Recent study', 2024), undatedWork('No year')] },
    )
    const found = await findReading(get, config, claim('A', [], 'recent'), 2026)
    expect(found.works.map((w) => w.title).sort()).toEqual(['Five years back', 'Recent study'])
  })

  it('foundationalAndEitherKeepOlderSemanticWorks', async () => {
    for (const recency of ['foundational', 'either'] as const) {
      const { get, calls } = fakeGet((query) =>
        param(query, 'search') !== undefined ? results([]) : { results: [dated('Old study', 2019), undatedWork('No year')] },
      )
      const found = await findReading(get, config, claim('A', [], recency), 2026)
      for (const call of calls) expect(param(call, 'filter'), recency).toBeUndefined()
      expect(found.works.map((w) => w.title).sort(), recency).toEqual(['No year', 'Old study'])
    }
  })

  it('searchRequestsUsePageSizeAndSelectFields', async () => {
    const { get, calls } = fakeGet(() => results([]))
    await findReading(get, config, claim('A', [], 'either'), 2026)
    expect(calls.length).toBeGreaterThan(0)
    for (const call of calls) {
      expect(param(call, 'per_page')).toBe('25')
      expect(param(call, 'select')).toBe(
        'id,doi,title,display_name,type,publication_year,authorships,primary_location,cited_by_count,open_access,abstract_inverted_index',
      )
    }
  })

  it('oneFailingSearchDoesNotBreakRun', async () => {
    const { get } = fakeGet((query) => {
      if (param(query, 'search') !== undefined) return results(['Keyword paper'])
      if (param(query, 'search.semantic') === 'A B') throw new OpenAlexError('transport', 'connection reset')
      return results(['Semantic paper'])
    })
    const found = await findReading(get, config, claim('A', ['B'], 'either'), 2026)
    const titles = found.works.map((w) => w.title)
    expect(titles).toContain('Keyword paper')
    expect(titles).toContain('Semantic paper')
    expect(found.errors).toHaveLength(1)
    expect(found.errors[0].stage).toBe('claimSemantic')
    expect(found.errors[0].query).toBe('A B')
  })

  it('failedKeywordCountsAsZeroAndFallbackRuns', async () => {
    const { get } = fakeGet((query) => {
      if (param(query, 'search') !== undefined) throw new OpenAlexError('status', 'HTTP 503', 503)
      return results(['Semantic one', 'Semantic two'])
    })
    const found = await findReading(get, config, claim('A', [], 'either'), 2026)
    expect(found.works).toHaveLength(2)
    expect(found.errors).toHaveLength(1)
    expect(found.errors[0].stage).toBe('keyword')
    expect(found.errors[0].query).toBe('A')
  })

  it('failedKeywordIsNotCountedAsTwoRecords', async () => {
    const { get, calls } = fakeGet((query) => {
      if (param(query, 'search') !== undefined) throw new OpenAlexError('transport', 'timed out')
      return results(['Semantic one'])
    })
    const found = await findReading(get, config, claim('A', ['B'], 'either'), 2026)
    expect(textsFor(calls, 'search.semantic'), 'a failed keyword search must still trigger one fallback').toEqual([
      'A',
      'A B',
    ])
    expect(found.errors).toHaveLength(1)
    expect(found.errors[0].stage).toBe('keyword')
    expect(found.errors[0].query).toBe('A')
  })

  it('politePoolAndApiKeyFromConfig', async () => {
    const withKeys = fakeGet(() => results([]))
    await findReading(withKeys.get, config, claim('A', ['B'], 'either'), 2026)
    for (const call of withKeys.calls) {
      expect(param(call, 'mailto')).toBe('pool@example.test')
      expect(param(call, 'api_key')).toBe('test-key')
    }

    const without = fakeGet(() => results([]))
    await findReading(without.get, noConfig, claim('A', ['B'], 'either'), 2026)
    for (const call of without.calls) {
      expect(param(call, 'mailto')).toBeUndefined()
      expect(param(call, 'api_key')).toBeUndefined()
    }
  })
})
