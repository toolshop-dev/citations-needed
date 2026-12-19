import { mkdtempSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { isTodoCase, validateDataset, type Dataset, type HarnessDeps } from '../evals/shared.ts'
import { main as structureMain } from '../evals/structure.ts'
import { main as planMain, checkKeyTerms, checkPlanQueries, queriesFrom } from '../evals/plan.ts'
import type { Claim } from '../src/pipeline/claims.ts'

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

const CLIMATE_CLAIM: Claim = { id: 'c1', text: 'Climate change emissions are rising.', evidence: 'statistic', note: '', recency: 'recent', sub_claims: [] }

describe('fix round 7: plan query count, key-term validation and matching', () => {
  it('the query count uses every entry, so a non-string entry fails it', () => {
    const reply = '{"searches":[{"query":"climate change emissions"},{"query":42}]}'
    expect(checkPlanQueries(queriesFrom(reply), CLIMATE_CLAIM, 1, 1).countOk).toBe(false)
  })

  it('a whitespace-only query is counted, so it cannot be dropped to pass the count', () => {
    const reply = '{"searches":[{"query":"climate change emissions"},{"query":"   "}]}'
    expect(checkPlanQueries(queriesFrom(reply), CLIMATE_CLAIM, 1, 1).countOk).toBe(false)
  })

  it('rejects an empty key_terms array, naming key_terms', () => {
    expect(() => validateDataset(planRaw({ key_terms: [] }), 'plan')).toThrow(/key_terms/)
  })

  it('rejects TODO inside a key_terms list, naming TODO; TODO is valid only as the whole field', () => {
    expect(() => validateDataset(planRaw({ key_terms: ['TODO', 'climate'] }), 'plan')).toThrow(/TODO/)
    expect(() => validateDataset(planRaw({ key_terms: 'TODO' }), 'plan')).not.toThrow()
  })

  it('a case whose key_terms is TODO still runs: the placeholder is for that field only', () => {
    expect(isTodoCase({ id: 'p1', claim: CLAIM, min_queries: 1, max_queries: 3, key_terms: 'TODO' }, 'plan')).toBe(false)
  })

  it('matches a key term after trimming it', () => {
    expect(checkKeyTerms(['climate change emissions'], ['  climate  '])).toMatchObject({ queriesPassing: 1, queriesFailing: 0 })
  })

  it('reports the key-term check as skipped, with a reason, when the reply is not JSON', () => {
    expect(checkKeyTerms(undefined, ['climate'])).toEqual({ skipped: true, reason: expect.stringMatching(/JSON/) })
  })

  it('a plan reply that is not JSON reports its key-term check as skipped, not as a pass', async () => {
    const dataset: Dataset = {
      stage: 'plan',
      description: 'd',
      cases: [{ id: 'p1', claim: CLAIM, min_queries: 1, max_queries: 3, key_terms: ['output'] }],
    }
    const resultsRoot = mkdtempSync(path.join(os.tmpdir(), 'evals-test-'))
    const deps: Partial<HarnessDeps> = {
      env: {},
      dataset: () => dataset,
      makeCall: () => async () => 'no json here',
      out: () => {},
      err: () => {},
      date: '2026-12-19',
      resultsRoot,
    }
    expect(await planMain(['--run', '--max-usd', '5'], deps)).toBe(0)
    const row = JSON.parse(readFileSync(path.join(resultsRoot, 'plan-2026-12-19.json'), 'utf8')).cases[0]
    expect(row.keyTermCheck.skipped).toBe(true)
  })
})

const selectRaw = (extra: Record<string, unknown>) => ({
  stage: 'select',
  description: 'd',
  cases: [{ id: 'sel1', claim: CLAIM, candidates: [{ id: 'k1' }], relevance: {}, ...extra }],
})

describe('fix round 9: plan query ranges, blank text, negatives, empty candidates', () => {
  it('plan cases p03 and p04 allow 3 queries, as the plan prompt does', () => {
    const plan = JSON.parse(readFileSync(path.join(import.meta.dirname, '..', 'evals', 'datasets', 'plan.json'), 'utf8'))
    for (const id of ['p03', 'p04']) {
      expect(plan.cases.find((c: { id: string }) => c.id === id).max_queries).toBe(3)
    }
  })

  it('rejects a structure case whose text is blank', () => {
    expect(() => validateDataset(structureRaw({ text: '   ' }), 'structure')).toThrow(/text/)
  })

  it('rejects a negative claim count or query count, naming the field', () => {
    expect(() => validateDataset(structureRaw({ min_claims: -1 }), 'structure')).toThrow(/min_claims/)
    expect(() => validateDataset(structureRaw({ max_claims: -2 }), 'structure')).toThrow(/max_claims/)
    expect(() => validateDataset(planRaw({ min_queries: -1 }), 'plan')).toThrow(/min_queries/)
    expect(() => validateDataset(planRaw({ max_queries: -3 }), 'plan')).toThrow(/max_queries/)
  })

  it('rejects a labelled select case with an empty candidate list, naming candidates', () => {
    expect(() => validateDataset(selectRaw({ candidates: [] }), 'select')).toThrow(/candidates/)
  })

  it('still accepts the select placeholder, whose candidate list is empty and whose labels are TODO', () => {
    const placeholder = { stage: 'select', description: 'd', cases: [{ id: 'TODO', claim: { id: 'TODO', text: 'TODO' }, candidates: [], relevance: 'TODO' }] }
    expect(() => validateDataset(placeholder, 'select')).not.toThrow()
  })
})

describe('fix round 10: agreed key terms, and results saved after each call', () => {
  it('every plan case key term appears in its claim text, case-insensitively', () => {
    const plan = JSON.parse(readFileSync(path.join(import.meta.dirname, '..', 'evals', 'datasets', 'plan.json'), 'utf8'))
    for (const c of plan.cases) {
      const text = String(c.claim.text).toLowerCase()
      for (const term of c.key_terms) {
        expect(text, `${c.id} key term "${term}"`).toContain(String(term).toLowerCase())
      }
    }
  })

  it('the results file is on disk before the second call is made', async () => {
    const dataset: Dataset = {
      stage: 'structure',
      description: 'd',
      cases: [
        { id: 's1', text: 'Remote work lifts output.', min_claims: 1, max_claims: 3 },
        { id: 's2', text: 'Commutes cost time.', min_claims: 1, max_claims: 3 },
      ],
    }
    const resultsRoot = mkdtempSync(path.join(os.tmpdir(), 'evals-test-'))
    const file = path.join(resultsRoot, 'structure-2026-12-19.json')
    const seenBySecondCall: string[] = []
    let calls = 0
    const deps: Partial<HarnessDeps> = {
      env: {},
      dataset: () => dataset,
      makeCall: () => async () => {
        calls++
        if (calls === 2) {
          try {
            seenBySecondCall.push(readFileSync(file, 'utf8'))
          } catch {
            seenBySecondCall.push('no file yet')
          }
        }
        return '{"claims":[{"text":"x","evidence":"none"}]}'
      },
      out: () => {},
      err: () => {},
      date: '2026-12-19',
      resultsRoot,
    }
    expect(await structureMain(['--run', '--max-usd', '5'], deps)).toBe(0)
    expect(seenBySecondCall[0]).not.toBe('no file yet')
    const before = JSON.parse(seenBySecondCall[0])
    expect(before.cases.map((c: { id: string }) => c.id)).toEqual(['s1'])
  })
})
