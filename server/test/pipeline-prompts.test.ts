import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { EVIDENCE, recencyText, searchPlanPrompt, selectPrompt, structurePrompt } from '../src/pipeline/prompts.ts'

// The fixture holds the prototype's prompt text, with these sample inputs substituted.
const fixture = readFileSync(path.join(import.meta.dirname, 'fixtures/prototype-prompts.txt'), 'utf8')
const parts = fixture.split(/^=== (\w+) ===\n/m).slice(1)
const expected = new Map<string, string>()
for (let i = 0; i < parts.length; i += 2) expected.set(parts[i], parts[i + 1].replace(/\n$/, ''))

const claim = { id: 'c1', text: 'SAMPLE CLAIM', evidence: 'statistic' as const, note: 'SAMPLE NOTE', recency: 'recent' as const, sub_claims: [] as string[] }
const candidate = {
  id: 'k1',
  type: 'article',
  title: 'SAMPLE TITLE',
  authors: 'A. Author',
  year: '2020',
  venue: 'SAMPLE VENUE',
  citations: 12,
  abstract: 'SAMPLE ABSTRACT',
  url: 'https://example.test/sample',
  doi: '',
  accessLabel: 'open access (follow the link to the free copy)',
  openalexId: 'W-SAMPLE',
}

describe('structurePrompt asks for a flat outline', () => {
  it('asks for sub_claims on each claim, with no parent_id, and shows sub_claims in the reply shape', () => {
    const prompt = structurePrompt('SAMPLE ARGUMENT')
    expect(prompt).not.toContain('parent_id')
    expect(prompt).toContain('"sub_claims"')
    expect(prompt).toContain('one level')
  })
})

describe('prototype prompts', () => {
  it('structurePrompt matches the prototype text', () => {
    expect(structurePrompt('SAMPLE ARGUMENT')).toBe(expected.get('structurePrompt'))
  })

  it('searchPlanPrompt matches the prototype text', () => {
    expect(searchPlanPrompt(claim, 'SAMPLE SUB-CLAIM')).toBe(expected.get('searchPlanPrompt'))
  })

  it('selectPrompt matches the prototype text', () => {
    expect(selectPrompt(claim, [candidate])).toBe(expected.get('selectPrompt'))
  })

  it('recencyText matches the prototype text for each recency', () => {
    const lines = (['recent', 'foundational', 'either'] as const).map(
      (recency) => `${recency}: ${recencyText({ recency })}`,
    )
    expect(lines.join('\n')).toBe(expected.get('recencyText'))
  })

  it('EVIDENCE labels match the prototype text', () => {
    const lines = Object.entries(EVIDENCE).map(([key, meta]) => `${key}: ${meta.label}`)
    expect(lines.join('\n')).toBe(expected.get('EVIDENCE'))
  })
})
