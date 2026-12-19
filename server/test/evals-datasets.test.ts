import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { isTodoCase, validateDataset } from '../evals/shared.ts'

const EVALS = path.resolve(import.meta.dirname, '..', 'evals')

describe('datasets', () => {
  it('select.json parses, has the documented shape, and holds one TODO placeholder', () => {
    const raw = JSON.parse(readFileSync(path.join(EVALS, 'datasets', 'select.json'), 'utf8'))
    const dataset = validateDataset(raw, 'select')
    expect(dataset.stage).toBe('select')
    expect(dataset.cases).toHaveLength(1)
    expect(dataset.cases[0].id).toBe('TODO')
    expect(dataset.cases.every((c) => isTodoCase(c, 'select'))).toBe(true)
  })

  it.each(['structure', 'plan'] as const)('%s.json parses, has the documented shape, and holds conductor-drafted, user-approved cases', (stage) => {
    const raw = JSON.parse(readFileSync(path.join(EVALS, 'datasets', `${stage}.json`), 'utf8'))
    const dataset = validateDataset(raw, stage)
    expect(dataset.stage).toBe(stage)
    expect(dataset.description).toContain('approved by the user')
    expect(dataset.description).not.toMatch(/DRAFT/)
    expect(dataset.cases.length).toBe(stage === 'structure' ? 10 : 8)
    expect(dataset.cases.some((c) => isTodoCase(c, stage))).toBe(false)
  })

  it('the README documents the dataset shape and the TODO rule', () => {
    const readme = readFileSync(path.join(EVALS, 'README.md'), 'utf8')
    expect(readme).toContain('"cases"')
    expect(readme).toContain('"relevance"')
    expect(readme).toContain('TODO')
    expect(readme).toContain('audit/evals/')
  })
})

describe('fix round 4: placeholder wording and README import note', () => {
  it('the select placeholder describes graded relevance, not a list of ids', () => {
    const raw = JSON.parse(readFileSync(path.join(EVALS, 'datasets', 'select.json'), 'utf8'))
    expect(raw.description).toContain('graded relevance')
    expect(raw.description).not.toContain('careful writer')
  })

  it('the README says the harness imports the stage module, which loads schema definitions and connects to nothing', () => {
    const readme = readFileSync(path.join(EVALS, 'README.md'), 'utf8')
    expect(readme).toContain('stage module')
    expect(readme).toContain('schema')
    expect(readme).toContain('nothing connects')
  })
})
