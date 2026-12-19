import { mkdtempSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseJudgeReply, judgePrompt, JUDGE_MODEL } from '../evals/judge.ts'
import { parsePicks, sameSet, score, summarise as summariseSelect, main as selectMain } from '../evals/select.ts'
import { validateDataset } from '../evals/shared.ts'
import { checkStructureReply } from '../evals/structure.ts'
import { checkPlanQueries, keyTerms, queriesFrom } from '../evals/plan.ts'
import type { Dataset, HarnessDeps, ModelCall } from '../evals/shared.ts'
import type { Claim } from '../src/pipeline/claims.ts'

const CLAIM: Claim = { id: 'c1', text: 'Remote work lifts output.', evidence: 'statistic', note: '', recency: 'recent', sub_claims: [] }
const CANDIDATE_IDS = new Set(['k1', 'k2', 'k3'])

describe('sameSet', () => {
  it('ignores order and repeats, and tells different sets apart', () => {
    expect(sameSet(['k2', 'k1', 'k1'], ['k1', 'k2'])).toBe(true)
    expect(sameSet(['k1'], ['k1', 'k2'])).toBe(false)
    expect(sameSet([], [])).toBe(true)
  })
})

describe('parsePicks', () => {
  it('keeps candidate ids, reports unknown ids, and drops a repeated id', () => {
    const reply = '{"selected":[{"candidate_id":"k1","why":"a"},{"candidate_id":"zz","why":"b"},{"candidate_id":"k1","why":"again"},{"candidate_id":"k2"}]}'
    expect(parsePicks(reply, CANDIDATE_IDS)).toEqual({
      selected: [
        { id: 'k1', why: 'a' },
        { id: 'k2', why: '' },
      ],
      invalidIds: ['zz'],
    })
  })

  it('throws when the reply has no JSON', () => {
    expect(() => parsePicks('no json here', CANDIDATE_IDS)).toThrow()
  })
})

describe('score', () => {
  // Grades: k1 = 1, k2 = 0.5, k3 = 0.25, k4 unlabelled (0). Relevant at 0.5 or above: k1 and k2.
  const grades = { k1: 1, k2: 0.5, k3: 0.25 }
  const all = ['k1', 'k2', 'k3', 'k4']

  it('gives nDCG by hand: DCG of picks [k2, k1, k3] over the ideal [1, 0.5, 0.25]', () => {
    // DCG = 0.5/log2(2) + 1/log2(3) + 0.25/log2(4) = 0.5 + 0.630930 + 0.125 = 1.255930
    // IDCG = 1/log2(2) + 0.5/log2(3) + 0.25/log2(4) = 1 + 0.315465 + 0.125 = 1.440465
    // nDCG = 1.255930 / 1.440465 = 0.871892
    expect(score(['k2', 'k1', 'k3'], grades, all).ndcg).toBeCloseTo(0.871892, 5)
  })

  it('counts a candidate as relevant at 0.5 or above: a 0.25 pick is not a hit, a 0.5 pick is', () => {
    const relevance = { a: 0.25, b: 0.5 }
    const ids = ['a', 'b']
    expect(score(['a'], relevance, ids)).toMatchObject({ recall: 0, precision: 0 })
    expect(score(['b'], relevance, ids)).toMatchObject({ recall: 1, precision: 1 })
  })

  it('gives null recall when nothing is labelled relevant, and null precision when nothing is picked', () => {
    expect(score(['k1'], {}, all)).toMatchObject({ recall: null, precision: 0 })
    expect(score([], { k1: 1 }, all)).toMatchObject({ recall: 0, precision: null, ndcg: 0 })
  })

  it('gives null nDCG when no candidate has a grade above zero', () => {
    expect(score(['k4'], {}, all).ndcg).toBeNull()
  })
})

describe('select dataset grades', () => {
  const candidates = [{ id: 'k1' }, { id: 'k2' }]
  const dataset = (relevance: unknown) => ({
    stage: 'select',
    description: 'd',
    cases: [{ id: 'sel1', claim: { id: 'c', text: 'x', evidence: 'none', note: '', recency: 'either', sub_claims: [] }, candidates, relevance }],
  })

  it('accepts the allowed grades, and a TODO placeholder', () => {
    expect(() => validateDataset(dataset({ k1: 1, k2: 0.75 }), 'select')).not.toThrow()
    expect(() => validateDataset(dataset('TODO'), 'select')).not.toThrow()
  })

  it('rejects a grade outside 1, 0.75, 0.5, 0.25 and 0', () => {
    expect(() => validateDataset(dataset({ k1: 0.6 }), 'select')).toThrow(/grade/)
  })

  it('rejects a relevance id that is not a candidate', () => {
    expect(() => validateDataset(dataset({ zz: 1 }), 'select')).toThrow(/zz/)
  })
})

describe('parseJudgeReply', () => {
  it('reads a whole-number score from 1 to 5 and a string reason', () => {
    expect(parseJudgeReply('{"score":5,"reason":"fits"}')).toEqual({ score: 5, reason: 'fits' })
  })

  it.each([
    ['a score of 0', '{"score":0,"reason":"x"}'],
    ['a score of 6', '{"score":6,"reason":"x"}'],
    ['a fractional score', '{"score":2.5,"reason":"x"}'],
    ['a string score', '{"score":"4","reason":"x"}'],
    ['no reason', '{"score":4}'],
    ['no JSON', 'four out of five'],
  ])('rejects %s', (_name, text) => {
    expect(() => parseJudgeReply(text)).toThrow()
  })

  it('builds the judge prompt with the rubric, the claim and each justification', () => {
    const prompt = judgePrompt('Remote work lifts output.', ['first why', 'second why'])
    expect(prompt).toContain('Score the justification from 1 to 5')
    expect(prompt).toContain('"Remote work lifts output."')
    expect(prompt).toContain('1. first why')
    expect(prompt).toContain('2. second why')
  })
})

describe('plan query checks', () => {
  it('keeps the key terms of a claim: four letters or more, minus stopwords', () => {
    expect([...keyTerms('The remote work that lifts output')].sort()).toEqual(['lifts', 'output', 'remote', 'work'])
  })

  it('reads queries, and gives none for a reply that is not a searches array', () => {
    // Every entry is kept: a blank query is null, so it still counts toward the query count.
    expect(queriesFrom('{"searches":[{"query":"remote work"},{"query":"  "}]}')).toEqual(['remote work', null])
    expect(queriesFrom('{"searches":"nope"}')).toBeUndefined()
    expect(queriesFrom('not json')).toBeUndefined()
  })

  it('passes when the count is in range and every query shares a key term with the claim', () => {
    const r = checkPlanQueries(['remote work', 'output productivity'], CLAIM, 2, 3)
    expect(r.ok).toBe(true)
  })

  it('fails a count out of range', () => {
    expect(checkPlanQueries(['remote work'], CLAIM, 2, 3).ok).toBe(false)
  })

  it('fails when one query shares no key term with its claim', () => {
    const r = checkPlanQueries(['remote work', 'soil chemistry'], CLAIM, 2, 3)
    expect(r.ok).toBe(false)
    expect(r.queries.map((q) => q.sharesKeyTerm)).toEqual([true, false])
  })

  it('reports no JSON as a failed check', () => {
    expect(checkPlanQueries(undefined, CLAIM, 2, 3)).toMatchObject({ json: false, ok: false })
  })
})

// A dataset with one select case, and a mock that answers each configuration by its model.
function routedDeps(picks: Record<string, string>, judgeReply: string, judged: string[]) {
  const dataset: Dataset = {
    stage: 'select',
    description: 'test',
    cases: [{ id: 'sel1', claim: CLAIM, candidates: [{ id: 'k1' }, { id: 'k2' }], relevance: { k1: 1 } }],
  }
  const lines: string[] = []
  const resultsRoot = mkdtempSync(path.join(os.tmpdir(), 'evals-test-'))
  const deps: Partial<HarnessDeps> = {
    env: { PIPELINE_SELECT_MODEL: 'anthropic:claude-haiku-5-5', PIPELINE_SELECT_EFFORT: 'low' },
    dataset: () => dataset,
    makeCall: (_stage, cfg) => {
      const call: ModelCall = async (prompt) => {
        if (cfg.model === JUDGE_MODEL) {
          judged.push(prompt)
          return judgeReply
        }
        return `{"selected":[{"candidate_id":"${picks[cfg.model]}","why":"because"}]}`
      }
      return call
    },
    out: (l) => lines.push(l),
    err: (l) => lines.push(l),
    date: '2026-12-19',
    resultsRoot,
  }
  const saved = () => JSON.parse(readFileSync(path.join(resultsRoot, 'select-2026-12-19.json'), 'utf8'))
  return { deps, saved, lines }
}

const SONNET = 'anthropic:claude-sonnet-5-5'
const HAIKU_LOW = 'anthropic:claude-haiku-5-5'

describe('select judge branch', () => {
  it('does not call the judge where the two configurations agree', async () => {
    const judged: string[] = []
    const r = routedDeps({ [HAIKU_LOW]: 'k1', [SONNET]: 'k1' }, '{"score":4,"reason":"ok"}', judged)
    expect(await selectMain(['--run', '--max-usd', '5', '--config', `${SONNET}:medium`], r.deps)).toBe(0)
    expect(judged).toHaveLength(0)
    expect(r.saved().cases[0]).toMatchObject({ agree: true })
  })

  it('calls the judge once per configuration where the picks disagree, and records its scores', async () => {
    const judged: string[] = []
    const r = routedDeps({ [HAIKU_LOW]: 'k1', [SONNET]: 'k2' }, '{"score":4,"reason":"ok"}', judged)
    expect(await selectMain(['--run', '--max-usd', '5', '--config', `${SONNET}:medium`], r.deps)).toBe(0)
    expect(judged).toHaveLength(2)
    const saved = r.saved()
    expect(saved.cases[0].agree).toBe(false)
    expect(saved.cases[0].configs.map((c: { judge: unknown }) => c.judge)).toEqual([
      { score: 4, reason: 'ok' },
      { score: 4, reason: 'ok' },
    ])
    expect(saved.summary.perConfig.map((c: { judgeMeanScore: number }) => c.judgeMeanScore)).toEqual([4, 4])
  })

  it('records a judge reply it cannot read, and the run goes on', async () => {
    const judged: string[] = []
    const r = routedDeps({ [HAIKU_LOW]: 'k1', [SONNET]: 'k2' }, 'a fine answer, no JSON', judged)
    expect(await selectMain(['--run', '--max-usd', '5', '--config', `${SONNET}:medium`], r.deps)).toBe(0)
    expect(r.saved().cases[0].configs[0].judge).toBe('judge failed: the response had no JSON in it')
  })
})

describe('checkStructureReply', () => {
  const good = '{"claims":[{"text":"Remote work lifts output.","evidence":"statistic"},{"text":"Commutes cost time.","evidence":"none"}]}'

  it('passes a reply with valid JSON, a count in range, and allowed evidence labels', () => {
    expect(checkStructureReply(good, 1, 3)).toMatchObject({ json: true, claimCount: 2, countOk: true, badEvidence: [], ok: true })
  })

  it('fails a reply with no JSON in it', () => {
    expect(checkStructureReply('Here are some claims: none.', 1, 3)).toMatchObject({ json: false, ok: false })
  })

  it('fails a reply whose claims are not an array', () => {
    expect(checkStructureReply('{"claims":"many"}', 1, 3)).toMatchObject({ json: true, ok: false })
  })

  it('fails a claim count below the labelled minimum or above the maximum', () => {
    expect(checkStructureReply(good, 3, 5)).toMatchObject({ claimCount: 2, countOk: false, ok: false })
    expect(checkStructureReply(good, 1, 1)).toMatchObject({ claimCount: 2, countOk: false, ok: false })
  })

  it('fails an evidence label that is not in the allowed set, and names it', () => {
    const bad = '{"claims":[{"text":"x","evidence":"vibes"}]}'
    expect(checkStructureReply(bad, 1, 3)).toMatchObject({ badEvidence: ['vibes'], ok: false })
  })

  it('fails a claim with no evidence label at all', () => {
    expect(checkStructureReply('{"claims":[{"text":"x"}]}', 1, 3)).toMatchObject({ ok: false })
  })
})

describe('summarise (select) and cut-short cases', () => {
  // Two configurations, so agreement is defined.
  const configs = [
    { model: 'anthropic:claude-haiku-5-5', effort: 'low' as const },
    { model: 'anthropic:claude-sonnet-5-5', effort: 'medium' as const },
  ]
  const complete = {
    id: 'a',
    agree: true,
    configs: [
      { model: 'anthropic:claude-haiku-5-5', effort: 'low', selected: ['k1'], recall: 1, precision: 1 },
      { model: 'anthropic:claude-sonnet-5-5', effort: 'medium', selected: ['k1'], recall: 1, precision: 1 },
    ],
  }
  const cutShort = { id: 'b', agree: false, incomplete: true, configs: [] }

  it('leaves an incomplete case out of the agreement denominator and reports it as incomplete', () => {
    const s = summariseSelect([complete, cutShort], configs)
    expect(s).toMatchObject({ cases: 1, agreed: 1, agreementRate: 1, incomplete: 1 })
  })

  it('gives a null agreement rate when every case is incomplete', () => {
    expect(summariseSelect([cutShort], configs)).toMatchObject({ cases: 0, agreementRate: null, incomplete: 1 })
  })
})

describe('fix round 4: nDCG over the whole candidate list, dedupe, and id checks', () => {
  it('scores one pick of three relevant candidates well below 1', () => {
    // Picks [a] over grades a=1, b=1, c=1, d=0. DCG = 1/log2(2) = 1.
    // IDCG over all candidates = 1/log2(2) + 1/log2(3) + 1/log2(4) + 0 = 2.130930.
    // nDCG = 1 / 2.130930 = 0.469279.
    expect(score(['a'], { a: 1, b: 1, c: 1, d: 0 }, ['a', 'b', 'c', 'd']).ndcg).toBeCloseTo(0.469279, 5)
  })

  it('does not exceed 1 when the same candidate is picked twice', () => {
    const s = score(['a', 'a'], { a: 1 }, ['a'])
    expect(s).toMatchObject({ recall: 1, precision: 1 })
    expect(s.ndcg).toBeLessThanOrEqual(1)
  })

  it('drops a candidate_id that is not a string instead of matching it by its text', () => {
    const r = parsePicks('{"selected":[{"candidate_id":1,"why":"x"}]}', new Set(['1']))
    expect(r.selected).toEqual([])
    expect(r.invalidIds).toHaveLength(1)
  })

  it('rejects a candidate list that repeats an id', () => {
    const repeated = {
      stage: 'select',
      description: 'd',
      cases: [{ id: 'sel1', claim: { id: 'c', text: 'x', evidence: 'none', note: '', recency: 'either', sub_claims: [] }, candidates: [{ id: 'k1' }, { id: 'k1' }], relevance: 'TODO' }],
    }
    expect(() => validateDataset(repeated, 'select')).toThrow(/repeat/)
  })

  it('rejects a candidate with no string id', () => {
    const noId = {
      stage: 'select',
      description: 'd',
      cases: [{ id: 'sel1', claim: { id: 'c', text: 'x', evidence: 'none', note: '', recency: 'either', sub_claims: [] }, candidates: [{ title: 'no id' }], relevance: 'TODO' }],
    }
    expect(() => validateDataset(noId, 'select')).toThrow(/id/)
  })

  it('reports agreement as null, not 1, when only one configuration runs', () => {
    const one = [{ model: 'anthropic:claude-haiku-5-5', effort: 'low' as const }]
    const complete = { id: 'a', agree: true, configs: [{ model: 'anthropic:claude-haiku-5-5', effort: 'low', selected: ['k1'], recall: 1, precision: 1 }] }
    expect(summariseSelect([complete], one)).toMatchObject({ cases: 1, agreementRate: null })
  })
})
