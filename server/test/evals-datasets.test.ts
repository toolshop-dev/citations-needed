import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { isTodoCase, validateDataset } from '../evals/shared.ts'

const EVALS = path.resolve(import.meta.dirname, '..', 'evals')

describe('datasets', () => {
  it.each(['structure', 'plan', 'select'] as const)('%s.json parses, has the documented shape, and holds one TODO placeholder', (stage) => {
    const raw = JSON.parse(readFileSync(path.join(EVALS, 'datasets', `${stage}.json`), 'utf8'))
    const dataset = validateDataset(raw, stage)
    expect(dataset.stage).toBe(stage)
    expect(dataset.cases).toHaveLength(1)
    expect(dataset.cases[0].id).toBe('TODO')
    expect(dataset.cases.every(isTodoCase)).toBe(true)
  })

  it('the README documents the dataset shape and the TODO rule', () => {
    const readme = readFileSync(path.join(EVALS, 'README.md'), 'utf8')
    expect(readme).toContain('"cases"')
    expect(readme).toContain('"relevant_ids"')
    expect(readme).toContain('TODO')
    expect(readme).toContain('audit/evals/')
  })
})
