import { describe, expect, it } from 'vitest'
import { dedupe, findReading, planSearches, selectCandidates, type Work } from '../src/pipeline/find-reading.ts'
import { searchPlanPrompt, selectPrompt } from '../src/pipeline/prompts.ts'

const claim = { id: 'c1', text: 'SAMPLE CLAIM', evidence: 'source' as const, note: '', recency: 'recent' as const, sub_claims: [] as string[] }

function work(title: string, year = '2020', extra: Partial<Work> = {}): Work {
  return {
    type: 'article', title, authors: 'A. Author', year, venue: 'V', citations: 1,
    abstract: '', url: 'https://example.test/x', doi: '', accessLabel: 'publisher page (check your access)',
    openalexId: `W-${title}`, ...extra,
  }
}

function fakeCall(text: string) {
  const prompts: string[] = []
  const call = async (prompt: string) => {
    prompts.push(prompt)
    return { text, ...fresh }
  }
  return { call, prompts }
}

// The source a fresh call reports, for fakes that answer as the Call type does.
const fresh = { cached: false, calledAt: '2026-05-01T09:00:00.000Z' }

describe('planSearches', () => {
  it('returns the trimmed queries, drops empty ones and sends searchPlanPrompt', async () => {
    const { call, prompts } = fakeCall('{"searches":[{"query":" alpha "},{"query":""},{"query":"beta"}]}')
    const { queries } = await planSearches({ ...claim, sub_claims: ['SUBS'] }, { call })
    expect(queries).toEqual(['alpha', 'beta'])
    expect(prompts).toEqual([searchPlanPrompt(claim, 'SUBS')])
  })

  it('keeps at most three queries', async () => {
    const { call } = fakeCall('{"searches":[{"query":"a"},{"query":"b"},{"query":"c"},{"query":"d"}]}')
    expect((await planSearches(claim, { call })).queries).toEqual(['a', 'b', 'c'])
  })

  it('throws when no search terms remain', async () => {
    const { call } = fakeCall('{"searches":[{"query":"   "}]}')
    await expect(planSearches(claim, { call })).rejects.toThrow('no search terms came back')
  })
})

describe('findReading retrieval', () => {
  it('runs keyword search, adds a semantic fallback when keyword finds fewer than two, and searches the claim with its sub-claims joined by "; "', async () => {
    const calls: [string, string, number | undefined][] = []
    const prompts: string[] = []
    const search = async (query: string, mode: 'keyword' | 'semantic', fromYear?: number) => {
      calls.push([query, mode, fromYear])
      if (query === 'alpha' && mode === 'keyword') return [work('A one'), work('A two', '2021')]
      if (query === 'beta' && mode === 'keyword') return [work('B one', '2019')]
      if (query === 'beta' && mode === 'semantic') return [work('B two', '2018')]
      if (query === 'SAMPLE CLAIM. SUB') return [work('C one', '2022')]
      return []
    }
    const { call: plan, prompts: planPrompts } = fakeCall('{"searches":[{"query":"alpha"},{"query":"beta"}]}')
    const { call: select } = fakeCall('{"selected":[]}')

    const reading = await findReading({ ...claim, sub_claims: ['SUB'] }, { plan, select, search })
    prompts.push(...planPrompts)

    const fromYear = new Date().getFullYear() - 5
    expect(calls).toHaveLength(4)
    expect(calls).toContainEqual(['alpha', 'keyword', fromYear])
    expect(calls).toContainEqual(['beta', 'keyword', fromYear])
    expect(calls).toContainEqual(['beta', 'semantic', fromYear])
    expect(calls).toContainEqual(['SAMPLE CLAIM. SUB', 'semantic', fromYear])
    expect(prompts).toEqual([searchPlanPrompt(claim, 'SUB')])
    expect(calls.some(([q, m]) => q === 'alpha' && m === 'semantic')).toBe(false)
    expect(reading.candidates.map((c) => c.title)).toEqual(['A one', 'A two', 'B one', 'B two', 'C one'])
  })

  it('omits fromYear for a claim that is not recent', async () => {
    const calls: [string, string, number | undefined][] = []
    const search = async (query: string, mode: 'keyword' | 'semantic', fromYear?: number) => {
      calls.push([query, mode, fromYear])
      return []
    }
    const { call: plan } = fakeCall('{"searches":[{"query":"alpha"}]}')
    const { call: select } = fakeCall('{"selected":[]}')

    await findReading({ ...claim, recency: 'either' }, { plan, select, search })

    expect(calls.length).toBeGreaterThan(0)
    expect(calls.every(([, , fromYear]) => fromYear === undefined)).toBe(true)
  })
})

describe('dedupe', () => {
  it('de-duplicates by normalised title and year, keeps the first, drops untitled items and numbers from k1', () => {
    const items = [
      work('The Gig Economy!', '2020', { abstract: 'first' }),
      work('the gig economy', '2020', { abstract: 'second' }),
      work('The Gig Economy', '2021'),
      work('   '),
      work(''),
    ]
    const candidates = dedupe(items)
    expect(candidates.map((c) => [c.id, c.title, c.year, c.abstract])).toEqual([
      ['k1', 'The Gig Economy!', '2020', 'first'],
      ['k2', 'The Gig Economy', '2021', ''],
    ])
  })

  it('drops items with a null or undefined title without throwing', () => {
    const items = [
      work(null as unknown as string),
      work(undefined as unknown as string),
      work('Valid title', '2020'),
    ]
    const candidates = dedupe(items)
    expect(candidates.map((c) => [c.id, c.title])).toEqual([['k1', 'Valid title']])
  })

  it('caps the list at 25', () => {
    const items = Array.from({ length: 30 }, (_, i) => work(`Title number ${i}`))
    const candidates = dedupe(items)
    expect(candidates).toHaveLength(25)
    expect(candidates.at(-1)?.id).toBe('k25')
  })
})

describe('selectCandidates', () => {
  const candidates = dedupe([work('First'), work('Second')])

  it('drops unknown ids, keeps the why as a string, and sends selectPrompt', async () => {
    const { call, prompts } = fakeCall(
      '{"selected":[{"candidate_id":"k2","why":"good"},{"candidate_id":"nope","why":"x"},{"candidate_id":"k1"}]}',
    )
    const result = await selectCandidates(claim, candidates, { call })
    expect(result.selected.map((s) => [s.item.id, s.why])).toEqual([
      ['k2', 'good'],
      ['k1', ''],
    ])
    expect(prompts).toEqual([selectPrompt(claim, candidates)])
  })

  it('keeps at most five selections', async () => {
    const many = dedupe(Array.from({ length: 7 }, (_, i) => work(`T${i}`)))
    const ids = many.map((c) => `{"candidate_id":"${c.id}","why":"w"}`).join(',')
    const { call } = fakeCall(`{"selected":[${ids}]}`)
    const result = await selectCandidates(claim, many, { call })
    expect(result.selected).toHaveLength(5)
  })

  it('returns at most three trimmed fallback searches', async () => {
    const { call } = fakeCall(
      '{"selected":[],"fallback_searches":[{"query":" one "},{"query":"two"},{"query":"three"},{"query":"four"}]}',
    )
    const result = await selectCandidates(claim, candidates, { call })
    expect(result.fallbackSearches).toEqual(['one', 'two', 'three'])
  })
})

describe('findReading stage reports (#91)', () => {
  it('calls onStage with planning, searching and selection in that order, as each stage starts', async () => {
    const stages: string[] = []
    const { call: plan } = fakeCall('{"searches":[{"query":"alpha"}]}')
    const { call: select } = fakeCall('{"selected":[]}')
    const search = async () => [work('A one')]
    await findReading(claim, {
      plan,
      select,
      search,
      onStage: (stage) => stages.push(stage),
    })
    expect(stages).toEqual(['planning', 'searching', 'selection'])
  })

  it('does not call select, so reports no selection stage, when there are no candidates', async () => {
    const stages: string[] = []
    const { call: plan } = fakeCall('{"searches":[{"query":"alpha"}]}')
    const { call: select } = fakeCall('{"selected":[]}')
    await findReading(claim, { plan, select, search: async () => [], onStage: (stage) => stages.push(stage) })
    expect(stages).toEqual(['planning', 'searching'])
  })
})
