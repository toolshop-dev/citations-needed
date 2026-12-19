import { mkdtempSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { isTodoCase, validateDataset, type Dataset, type HarnessDeps } from '../evals/shared.ts'
import { main as structureMain } from '../evals/structure.ts'
import { main as planMain, checkKeyTerms } from '../evals/plan.ts'

const CLAIM = { id: 'c1', text: 'Remote work lifts output.', evidence: 'statistic', note: '', recency: 'recent', sub_claims: [] }

const structureRaw = (extra: Record<string, unknown>) => ({
  stage: 'structure',
  description: 'd',
  cases: [{ id: 's1', text: 'Remote work lifts output.', min_claims: 1, max_claims: 3, ...extra }],
})
const planRaw = (extra: Record<string, unknown>) => ({
  stage: 'plan',
  description: 'd',
  cases: [{ id: 'p1', claim: CLAIM, min_queries: 1, max_queries: 3, ...extra }],
})

describe('approved optional fields are validated', () => {
  it('accepts expected_evidence labels from the allowed set, and a TODO value', () => {
    expect(() => validateDataset(structureRaw({ expected_evidence: ['statistic', 'none'] }), 'structure')).not.toThrow()
    expect(() => validateDataset(structureRaw({ expected_evidence: 'TODO' }), 'structure')).not.toThrow()
  })

  it('rejects an expected_evidence label that is not allowed, and names it', () => {
    expect(() => validateDataset(structureRaw({ expected_evidence: ['vibes'] }), 'structure')).toThrow(/expected_evidence.*vibes/)
  })

  it('accepts key_terms that are non-empty strings, and rejects a non-string or empty term by name', () => {
    expect(() => validateDataset(planRaw({ key_terms: ['remote', 'output'] }), 'plan')).not.toThrow()
    expect(() => validateDataset(planRaw({ key_terms: [1] }), 'plan')).toThrow(/key_terms/)
    expect(() => validateDataset(planRaw({ key_terms: [''] }), 'plan')).toThrow(/key_terms/)
  })

  it('a case whose only TODO is an optional field still runs', () => {
    expect(isTodoCase({ id: 's1', text: 'x', min_claims: 1, max_claims: 2, expected_evidence: 'TODO' }, 'structure')).toBe(false)
  })
})

describe('expected_evidence is echoed to the results', () => {
  it('writes each structure case’s expected_evidence into its result entry', async () => {
    const dataset: Dataset = {
      stage: 'structure',
      description: 'd',
      cases: [{ id: 's1', text: 'Remote work lifts output.', min_claims: 1, max_claims: 3, expected_evidence: ['source'] }],
    }
    const resultsRoot = mkdtempSync(path.join(os.tmpdir(), 'evals-test-'))
    const deps: Partial<HarnessDeps> = {
      env: {},
      dataset: () => dataset,
      makeCall: () => async () => '{"claims":[{"text":"Remote work lifts output.","evidence":"none"}]}',
      out: () => {},
      err: () => {},
      date: '2026-12-19',
      resultsRoot,
    }
    expect(await structureMain(['--run', '--max-usd', '5'], deps)).toBe(0)
    const saved = JSON.parse(readFileSync(path.join(resultsRoot, 'structure-2026-12-19.json'), 'utf8'))
    expect(saved.cases[0].expected_evidence).toEqual(['source'])
  })
})

describe('plan key-term check', () => {
  it('passes a query that contains a key term, case-insensitively, and fails one that does not', () => {
    expect(checkKeyTerms(['Remote WORK', 'soil'], ['remote'])).toEqual({
      skipped: false,
      queriesPassing: 1,
      queriesFailing: 1,
      failingQueries: ['soil'],
    })
  })

  it('is skipped, and says so, when the case has no key_terms', () => {
    expect(checkKeyTerms(['x'], undefined)).toEqual({ skipped: true, reason: 'no key_terms in this case' })
  })

  it('is reported apart and does not change the query-count or claim-term result', async () => {
    // Both queries share "remote" with the claim, the count (2) is in range, and only one query has the key term "output".
    const dataset: Dataset = {
      stage: 'plan',
      description: 'd',
      cases: [{ id: 'p1', claim: CLAIM, min_queries: 1, max_queries: 3, key_terms: ['output'] }],
    }
    const resultsRoot = mkdtempSync(path.join(os.tmpdir(), 'evals-test-'))
    const deps: Partial<HarnessDeps> = {
      env: {},
      dataset: () => dataset,
      makeCall: () => async () => '{"searches":[{"query":"remote work output"},{"query":"remote productivity"}]}',
      out: () => {},
      err: () => {},
      date: '2026-12-19',
      resultsRoot,
    }
    expect(await planMain(['--run', '--max-usd', '5'], deps)).toBe(0)
    const row = JSON.parse(readFileSync(path.join(resultsRoot, 'plan-2026-12-19.json'), 'utf8')).cases[0]
    expect(row.ok).toBe(true)
    expect(row.keyTermCheck).toEqual({ skipped: false, queriesPassing: 1, queriesFailing: 1, failingQueries: ['remote productivity'] })
  })
})
