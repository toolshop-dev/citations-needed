import { describe, expect, it } from 'vitest'
import { runStructure } from '../src/pipeline/structure.ts'
import { structurePrompt } from '../src/pipeline/prompts.ts'

describe('runStructure', () => {
  it('sends structurePrompt(text) and returns claims in the prototype shape', async () => {
    const prompts: string[] = []
    const call = async (prompt: string) => {
      prompts.push(prompt)
      return {
        text: 'Here is the outline.\n{"claims":[{"id":"c1","parent_id":null,"text":"Remote work lifts output.","evidence":"statistic","note":"needs data","recency":"recent"},{"id":"c2","parent_id":"c1","text":"Commutes are lost time.","evidence":"none","note":"","recency":"either"}]}\nThat is all.',
      }
    }

    const claims = await runStructure('SAMPLE ARGUMENT', { call })

    expect(prompts).toEqual([structurePrompt('SAMPLE ARGUMENT')])
    expect(claims).toEqual([
      { id: 'c1', parent_id: null, text: 'Remote work lifts output.', evidence: 'statistic', note: 'needs data', recency: 'recent' },
      { id: 'c2', parent_id: 'c1', text: 'Commutes are lost time.', evidence: 'none', note: '', recency: 'either' },
    ])
  })
})
