import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { type JsonGet } from '../src/openalex/client.ts'
import { openAlexConfig } from '../src/openalex/config.ts'
import { createPipelineSearch, OPEN_ACCESS_LABEL } from '../src/openalex/pipeline-search.ts'
import { findReading } from '../src/pipeline/find-reading.ts'
import { searchPlanPrompt, selectPrompt } from '../src/pipeline/prompts.ts'

const recorded = JSON.parse(readFileSync(path.resolve(import.meta.dirname, 'fixtures/openalex-work-full.json'), 'utf8'))
const second = {
  ...recorded,
  id: 'https://openalex.org/W9000000002',
  doi: 'https://doi.org/10.1000/second.2021.002',
  title: 'Second Recorded Study',
  display_name: 'Second Recorded Study',
  publication_year: 2021,
  open_access: { is_oa: false, oa_status: 'closed' },
}

const claim = { id: 'c1', text: 'SAMPLE CLAIM', evidence: 'source' as const, note: '', recency: 'either' as const, sub_claims: ['SUB'] }

// A recorded OpenAlex response: two works for any keyword or semantic query.
function recordedOpenAlex() {
  const calls: Array<{ mode: 'keyword' | 'semantic'; query: string }> = []
  const get: JsonGet = async (_url, query) => {
    const key = query.find(([name]) => name === 'search' || name === 'search.semantic')!
    calls.push({ mode: key[0] === 'search' ? 'keyword' : 'semantic', query: key[1] })
    return { results: [recorded, second] }
  }
  return { get, calls }
}

describe('find reading with the OpenAlex search bound', () => {
  it('plans, searches OpenAlex through the bound search, and selects a candidate with its reason', async () => {
    const openAlex = recordedOpenAlex()
    const search = createPipelineSearch(openAlex.get, openAlexConfig({}))
    const prompts: string[] = []
    const plan = async (prompt: string) => {
      prompts.push(prompt)
      return { text: '{"searches":[{"query":"sample things"}]}', cached: false, calledAt: '2026-05-01T09:00:00.000Z' }
    }
    const select = async (prompt: string) => {
      prompts.push(prompt)
      return { text: '{"selected":[{"candidate_id":"k2","why":"tests the second work"}],"fallback_searches":[]}', cached: false, calledAt: '2026-05-01T09:00:00.000Z' }
    }

    const reading = await findReading(claim, { plan, select, search })

    expect(reading.queries).toEqual(['sample things'])
    expect(reading.candidates.map((c) => [c.id, c.openalexId, c.doi])).toEqual([
      ['k1', 'W2741809807', '10.1000/example.2019.001'],
      ['k2', 'W9000000002', '10.1000/second.2021.002'],
    ])
    expect(reading.selected.map((s) => [s.item.openalexId, s.why])).toEqual([['W9000000002', 'tests the second work']])
    expect(reading.fallbackSearches).toEqual([])

    expect(openAlex.calls).toContainEqual({ mode: 'keyword', query: 'sample things' })
    expect(openAlex.calls).toContainEqual({ mode: 'semantic', query: 'SAMPLE CLAIM. SUB' })
    expect(prompts[0]).toBe(searchPlanPrompt(claim, 'SUB'))
    expect(prompts[1]).toContain(OPEN_ACCESS_LABEL)
    expect(prompts[1]).toBe(selectPrompt(claim, reading.candidates))
  })
})
