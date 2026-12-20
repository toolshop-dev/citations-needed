import { describe, expect, it } from 'vitest'
import { ndcgByCase, pairedSummary, parseSpec } from '../evals/paired.ts'

const HAIKU = 'anthropic:claude-haiku-5-5'
const SONNET = 'anthropic:claude-sonnet-5-5'

describe('ndcgByCase', () => {
  it('reads the nDCG of one configuration for each case, and keeps null for a case that errored', () => {
    const result = {
      cases: [
        { id: 'a', configs: [{ model: HAIKU, effort: 'medium', ndcg: 0.5 }, { model: SONNET, effort: 'medium', ndcg: 0.6 }] },
        { id: 'b', configs: [{ model: HAIKU, effort: 'medium', ndcg: null }] },
      ],
    }
    expect([...ndcgByCase(result, HAIKU, 'medium')]).toEqual([
      ['a', 0.5],
      ['b', null],
    ])
  })

  it('refuses a case id that appears twice, rather than keeping one of the two', () => {
    const result = {
      cases: [
        { id: 'x', configs: [{ model: HAIKU, effort: 'medium', ndcg: 0.1 }] },
        { id: 'x', configs: [{ model: HAIKU, effort: 'medium', ndcg: 0.9 }] },
      ],
    }
    expect(() => ndcgByCase(result, HAIKU, 'medium')).toThrow('x appears twice')
  })

  it('reads nothing for a configuration that the file does not hold', () => {
    const result = { cases: [{ id: 'a', configs: [{ model: HAIKU, effort: 'low', ndcg: 0.5 }] }] }
    expect(ndcgByCase(result, HAIKU, 'medium').size).toBe(0)
  })
})

describe('pairedSummary', () => {
  it('drops a case where either side is null, and reports the paired means and difference', () => {
    const summary = pairedSummary(
      new Map([['a', 0.5], ['b', 0.6], ['c', 0.7], ['d', null]]),
      new Map([['a', 0.4], ['b', 0.6], ['c', 0.8], ['d', 0.9]]),
    )
    expect(summary.n).toBe(3)
    expect(summary.meanA).toBeCloseTo(0.6, 10)
    expect(summary.meanB).toBeCloseTo(0.6, 10)
    expect(summary.meanDiff).toBeCloseTo(0, 10)
  })

  it('gives an interval that contains the mean difference, and the same interval on every run', () => {
    const a = new Map([['a', 0.5], ['b', 0.7], ['c', 0.4], ['d', 0.6], ['e', 0.55]])
    const b = new Map([['a', 0.6], ['b', 0.65], ['c', 0.5], ['d', 0.7], ['e', 0.6]])
    const first = pairedSummary(a, b)
    const second = pairedSummary(a, b)
    expect(first.bootstrap[0]).toBeLessThanOrEqual(first.meanDiff)
    expect(first.bootstrap[1]).toBeGreaterThanOrEqual(first.meanDiff)
    expect(second.bootstrap).toEqual(first.bootstrap)
  })

  it('collapses the interval to the mean when every paired difference is the same', () => {
    const summary = pairedSummary(new Map([['a', 0.5], ['b', 0.6]]), new Map([['a', 0.4], ['b', 0.5]]))
    expect(summary.meanDiff).toBeCloseTo(0.1, 10)
    expect(summary.bootstrap[0]).toBeCloseTo(0.1, 10)
    expect(summary.bootstrap[1]).toBeCloseTo(0.1, 10)
  })
})

describe('parseSpec', () => {
  it('splits the file, the provider:model and the effort, keeping the model colon', () => {
    expect(parseSpec('audit/x.json=anthropic:claude-haiku-5-5:medium', '--a')).toEqual({
      file: 'audit/x.json',
      model: 'anthropic:claude-haiku-5-5',
      effort: 'medium',
    })
  })

  it('refuses a missing file, a missing model, or an empty effort, and names the flag', () => {
    for (const text of [undefined, 'audit/x.json', '=anthropic:m:low', 'audit/x.json=anthropic:m:', 'audit/x.json=anthropic:m']) {
      expect(() => parseSpec(text, '--b')).toThrow('--b must be')
    }
  })
})
