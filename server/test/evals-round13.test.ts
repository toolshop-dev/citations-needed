import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { validateDataset } from '../evals/shared.ts'

const raw = JSON.parse(readFileSync(new URL('../evals/datasets/plan.json', import.meta.url), 'utf8'))
const subClaimsOf = (id: string) => (raw.cases.find((c: { id: string }) => c.id === id)?.claim.sub_claims as unknown)

// Approved by the user, exact wording from the drafts.
const APPROVED: Record<string, string[]> = {
  p02: ['Coffee intake raises blood pressure', 'Caffeine from coffee causes irregular heartbeat'],
  p05: ['Minimum wage increases reduce teenage employment', 'Minimum wage increases raise unemployment among low-skilled workers'],
  p07: ['Nuclear power causes more deaths per unit of energy than other sources', 'Nuclear accidents cause long-term harm to health and land'],
}
const HELD = ['p01', 'p03', 'p04', 'p06', 'p08']

describe('round 13: approved plan sub_claims', () => {
  it.each(Object.keys(APPROVED))('%s carries the approved sub-claims', (id) => {
    expect(subClaimsOf(id)).toEqual(APPROVED[id])
  })

  it.each(HELD)('%s keeps sub_claims []', (id) => {
    expect(subClaimsOf(id)).toEqual([])
  })

  it('the dataset still passes validation', () => {
    expect(() => validateDataset(raw, 'plan')).not.toThrow()
  })
})
