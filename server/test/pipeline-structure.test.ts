import { describe, expect, it } from 'vitest'
import { runStructure } from '../src/pipeline/structure.ts'
import { structurePrompt } from '../src/pipeline/prompts.ts'

describe('runStructure', () => {
  it('sends structurePrompt(text) and returns claims in the prototype shape', async () => {
    const prompts: string[] = []
    const call = async (prompt: string) => {
      prompts.push(prompt)
      return {
        text: 'Here is the outline.\n{"claims":[{"id":"c1","text":"Remote work lifts output.","evidence":"statistic","note":"needs data","recency":"recent","sub_claims":["Commutes are lost time."]},{"id":"c2","text":"Commutes are lost time.","evidence":"none","note":"","recency":"either","sub_claims":[]}]}\nThat is all.',
        cached: true,
        calledAt: '2026-05-01T09:00:00.000Z',
      }
    }

    const { claims, source } = await runStructure('SAMPLE ARGUMENT', { call })

    expect(prompts).toEqual([structurePrompt('SAMPLE ARGUMENT')])
    expect(source).toEqual({ cached: true, calledAt: '2026-05-01T09:00:00.000Z' })
    expect(claims).toEqual([
      { id: 'c1', text: 'Remote work lifts output.', evidence: 'statistic', note: 'needs data', recency: 'recent', sub_claims: ['Commutes are lost time.'] },
      { id: 'c2', text: 'Commutes are lost time.', evidence: 'none', note: '', recency: 'either', sub_claims: [] },
    ])
  })
})
