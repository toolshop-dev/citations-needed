import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

type PlanCase = { id: string; min_queries: number; max_queries: number }
const plan = JSON.parse(readFileSync(new URL('../evals/datasets/plan.json', import.meta.url), 'utf8')) as { cases: PlanCase[] }

// Approved by the user: these six cases ask for 2 or 3 queries, so a one-query reply must not pass the count check.
const TWO_MINIMUM = ['p01', 'p02', 'p03', 'p04', 'p06', 'p08']

describe('round 12: plan min_queries', () => {
  it.each(TWO_MINIMUM)('%s has min_queries 2', (id) => {
    expect(plan.cases.find((c) => c.id === id)?.min_queries).toBe(2)
  })

  it('p05 and p07 keep their 2 to 4 range', () => {
    expect(plan.cases.filter((c) => c.id === 'p05' || c.id === 'p07').map((c) => [c.min_queries, c.max_queries])).toEqual([
      [2, 4],
      [2, 4],
    ])
  })

  it('every case has min_queries no greater than max_queries', () => {
    for (const c of plan.cases) expect(c.min_queries).toBeLessThanOrEqual(c.max_queries)
  })
})
