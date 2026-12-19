import { mkdtempSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { validateDataset, type Dataset, type HarnessDeps, type ModelCall } from '../evals/shared.ts'
import { main as planMain } from '../evals/plan.ts'
import type { Claim } from '../src/pipeline/claims.ts'

const CLAIM: Claim = { id: 'c1', text: 'Remote work lifts output.', evidence: 'statistic', note: '', recency: 'recent', sub_claims: [] }

function planCase(sub_claims: unknown) {
  return { id: 'p1', claim: { ...CLAIM, sub_claims }, min_queries: 2, max_queries: 3 }
}

// Item 1: the plan prompt carries the same sub-claims the pipeline sends (trimmed, de-duplicated).
describe('round 14: plan prompt uses the pipeline sub-claim normaliser', () => {
  it('[" A ", "A", "B"] reaches the prompt as "A; B"', async () => {
    const dataset: Dataset = { stage: 'plan', description: 'test', cases: [planCase([' A ', 'A', 'B'])] }
    const prompts: string[] = []
    const deps: Partial<HarnessDeps> = {
      env: {},
      dataset: () => dataset,
      makeCall: () => {
        const call: ModelCall = async (prompt) => {
          prompts.push(prompt)
          return '{"queries":["a"]}'
        }
        return call
      },
      out: () => {},
      err: () => {},
      date: '2026-12-19',
      resultsRoot: mkdtempSync(path.join(os.tmpdir(), 'evals-r14-')),
    }
    expect(await planMain(['--run', '--max-usd', '5'], deps)).toBe(0)
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain('A; B')
    // The untrimmed, duplicated join is " A ; A; B"; the normalised list has no untrimmed or repeated entry.
    expect(prompts[0]).not.toContain(' A ;')
    expect(prompts[0]).not.toContain('A ; A')
  })
})

// Item 2: sub_claims entries must be non-empty strings after trimming; a TODO entry is rejected by name.
function planDataset(sub_claims: unknown): unknown {
  return { stage: 'plan', description: 'test', cases: [planCase(sub_claims)] }
}

describe('round 14: validateDataset checks sub_claims entries', () => {
  it.each([
    ['a number', [5]],
    ['null', [null]],
    ['an object', [{ text: 'x' }]],
    ['an empty string', ['']],
    ['whitespace only', ['   ']],
    ['a TODO entry in the list', ['Fine claim', 'TODO']],
  ])('rejects %s and names sub_claims', (_name, value) => {
    expect(() => validateDataset(planDataset(value), 'plan')).toThrow(/sub_claims/)
  })

  it('still accepts a whole-field TODO and an array of non-blank strings', () => {
    expect(() => validateDataset(planDataset('TODO'), 'plan')).not.toThrow()
    expect(() => validateDataset(planDataset(['Coffee intake raises blood pressure']), 'plan')).not.toThrow()
  })
})
