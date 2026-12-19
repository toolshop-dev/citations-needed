import { mkdtempSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseJudgeReply, judgePrompt, JUDGE_MODEL } from '../evals/judge.ts'
import { parsePicks, sameSet, score, main as selectMain } from '../evals/select.ts'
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
  it('gives recall over the labelled ids and precision over the picks', () => {
    expect(score(['k1', 'k3'], ['k1', 'k2'])).toEqual({ recall: 0.5, precision: 0.5 })
  })

  it('gives null recall when nothing is labelled and null precision when nothing is picked', () => {
    expect(score(['k1'], [])).toEqual({ recall: null, precision: 0 })
    expect(score([], ['k1'])).toEqual({ recall: 0, precision: null })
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
    expect(queriesFrom('{"searches":[{"query":"remote work"},{"query":"  "}]}')).toEqual(['remote work'])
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
    cases: [{ id: 'sel1', claim: CLAIM, candidates: [{ id: 'k1' }, { id: 'k2' }], relevant_ids: ['k1'] }],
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
    expect(r.saved().cases[0].configs[0].judge).toEqual(expect.stringContaining('judge'))
  })
})
