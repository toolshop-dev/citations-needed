import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { estimateCallUsd, estimateTokens, EXPECTED_OUTPUT_TOKENS, type Dataset, type HarnessDeps, type ModelCall } from '../evals/shared.ts'
import { JUDGE_MODEL } from '../evals/judge.ts'
import { main as structureMain } from '../evals/structure.ts'
import { main as planMain } from '../evals/plan.ts'
import { main as selectMain } from '../evals/select.ts'
import { structurePrompt, searchPlanPrompt, selectPrompt } from '../src/pipeline/prompts.ts'
import type { Claim } from '../src/pipeline/claims.ts'

const HAIKU = 'anthropic:claude-haiku-5-5'
const CLAIM: Claim = { id: 'c1', text: 'Remote work lifts output.', evidence: 'statistic', note: '', recency: 'recent', sub_claims: [] }
const CANDIDATES = [
  { id: 'k1', type: 'article', title: 'Remote work and output', authors: 'A', year: '2023', venue: 'J', citations: 4, accessLabel: 'open access', abstract: 'x', url: '', doi: '', openalexId: 'W1' },
  { id: 'k2', type: 'article', title: 'Office design', authors: 'B', year: '2019', venue: 'J', citations: 1, accessLabel: 'publisher page', abstract: 'y', url: '', doi: '', openalexId: 'W2' },
]

type Harness = { deps: Partial<HarnessDeps>; out: string[]; err: string[]; calls: string[]; makeCalls: number; replies: string[] }

// A harness whose model calls are counted and answered with the given replies (cycled). Nothing else is injected.
function harness(options: { dataset?: Dataset; replies?: string[]; env?: Record<string, string | undefined> } = {}): Harness {
  const h: Harness = { deps: {}, out: [], err: [], calls: [], makeCalls: 0, replies: options.replies ?? ['{}'] }
  let i = 0
  h.deps = {
    env: options.env ?? {},
    makeCall: () => {
      h.makeCalls++
      return async (prompt: string) => {
        h.calls.push(prompt)
        return h.replies[i++ % h.replies.length]
      }
    },
    out: (line) => h.out.push(line),
    err: (line) => h.err.push(line),
    date: '2026-12-19',
    resultsRoot: mkdtempSync(path.join(os.tmpdir(), 'evals-test-')),
    dataset: options.dataset ? () => options.dataset! : undefined,
  }
  return h
}

const structureDataset: Dataset = {
  stage: 'structure',
  description: 'test',
  cases: [{ id: 's1', text: 'Remote work lifts output.', min_claims: 1, max_claims: 3 }],
}
const planDataset: Dataset = {
  stage: 'plan',
  description: 'test',
  cases: [{ id: 'p1', claim: CLAIM, min_queries: 2, max_queries: 3 }],
}
const selectDataset: Dataset = {
  stage: 'select',
  description: 'test',
  cases: [{ id: 'sel1', claim: CLAIM, candidates: CANDIDATES, relevance: { k1: 1 } }],
}

describe('dry run of each script', () => {
  it('structure prints calls and an estimate and makes no model call', async () => {
    const h = harness({ dataset: structureDataset })
    expect(await structureMain(['--dry-run'], h.deps)).toBe(0)
    expect(h.makeCalls).toBe(0)
    expect(h.calls).toHaveLength(0)
    const text = h.out.join('\n')
    expect(text).toContain('calls: 1')
    expect(text).toMatch(/estimated cost: \$\d+\.\d{4}/)
  })

  it('plan prints calls and an estimate and makes no model call', async () => {
    const h = harness({ dataset: planDataset })
    expect(await planMain(['--dry-run'], h.deps)).toBe(0)
    expect(h.makeCalls).toBe(0)
    expect(h.calls).toHaveLength(0)
    expect(h.out.join('\n')).toMatch(/calls: 1[\s\S]*estimated cost: \$\d+\.\d{4}/)
  })

  it('select prints calls for each configuration plus the judge worst case, and makes no model call', async () => {
    const h = harness({ dataset: selectDataset, env: {} })
    expect(await selectMain(['--dry-run', '--config', 'anthropic:claude-haiku-5-5:low'], h.deps)).toBe(0)
    expect(h.makeCalls).toBe(0)
    expect(h.calls).toHaveLength(0)
    const text = h.out.join('\n')
    // Two configurations (DEFAULTS select plus the flag) give two select calls and up to two judge calls.
    expect(text).toContain('calls: 2')
    expect(text).toContain('judge: up to 2')
    expect(text).toMatch(/estimated cost: \$\d+\.\d{4}/)
  })

  it('the select dry run plans its 32 real cases at the baseline config and never calls a model', async () => {
    const h = harness()
    expect(await selectMain(['--dry-run'], h.deps)).toBe(0)
    expect(h.makeCalls).toBe(0)
    expect(h.out.join('\n')).toContain('calls: 32')
    expect(h.out.join('\n')).toMatch(/estimated cost: \$\d+\.\d{4}/)
  })

  it.each([
    ['structure', structureMain, 34],
    ['plan', planMain, 32],
  ] as const)('the %s dry run plans its real approved cases, with an estimate above zero, and makes no model call', async (_name, main, calls) => {
    const h = harness()
    expect(await main(['--dry-run'], h.deps)).toBe(0)
    expect(h.makeCalls).toBe(0)
    expect(h.calls).toHaveLength(0)
    expect(h.out.join('\n')).toContain(`calls: ${calls}`)
    expect(h.out.join('\n')).toMatch(/estimated cost: \$\d+\.\d{4}/)
    expect(h.out.join('\n')).not.toContain('estimated cost: $0.0000')
  })

  it('plan --dry-run --openalex makes no network call and says so', async () => {
    const h = harness({ dataset: planDataset })
    let networkCalls = 0
    h.deps.openAlexGet = async () => {
      networkCalls++
      return { results: [] }
    }
    expect(await planMain(['--dry-run', '--openalex'], h.deps)).toBe(0)
    expect(networkCalls).toBe(0)
    expect(h.out.join('\n')).toContain('openalex: skipped in a dry run')
  })
})

describe('real run refusal', () => {
  it.each([
    ['structure', structureMain],
    ['plan', planMain],
    ['select', selectMain],
  ])('%s refuses --run without --max-usd, names both flags, and makes no call', async (_name, main) => {
    const h = harness({ dataset: structureDataset })
    expect(await main(['--run'], h.deps)).toBe(2)
    expect(h.err.join('\n')).toContain('--run')
    expect(h.err.join('\n')).toContain('--max-usd')
    expect(h.makeCalls).toBe(0)
    expect(h.calls).toHaveLength(0)
  })
})

describe('real run cap', () => {
  it('structure stops before the call that would pass --max-usd and writes what it has', async () => {
    const dataset: Dataset = {
      stage: 'structure',
      description: 'test',
      cases: [
        { id: 'a', text: 'First argument about work.', min_claims: 1, max_claims: 3 },
        { id: 'b', text: 'Second argument about work.', min_claims: 1, max_claims: 3 },
      ],
    }
    const first = estimateCallUsd(HAIKU, structurePrompt('First argument about work.'), 1500)
    const h = harness({ dataset, replies: ['{"claims":[{"text":"x","evidence":"none"}]}'] })
    expect(await structureMain(['--run', '--max-usd', String(first * 1.5)], h.deps)).toBe(3)
    expect(h.calls).toHaveLength(1)
    expect(h.err.join('\n')).toContain('--max-usd')
    const file = path.join(h.deps.resultsRoot!, 'structure-2026-12-19.json')
    expect(readdirSync(h.deps.resultsRoot!)).toEqual(['structure-2026-12-19.json'])
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ stage: 'structure', stoppedAtCap: true })
  })

  it('plan stops at the cap with a mocked client and never makes the second call', async () => {
    const dataset: Dataset = {
      stage: 'plan',
      description: 'test',
      cases: [
        { id: 'p1', claim: CLAIM, min_queries: 2, max_queries: 3 },
        { id: 'p2', claim: { ...CLAIM, id: 'c2' }, min_queries: 2, max_queries: 3 },
      ],
    }
    const first = estimateCallUsd(HAIKU, searchPlanPrompt(CLAIM, ''), 300)
    const h = harness({ dataset, replies: ['{"searches":[{"query":"remote work output"}]}'] })
    expect(await planMain(['--run', '--max-usd', String(first * 1.5)], h.deps)).toBe(3)
    expect(h.calls).toHaveLength(1)
  })

  it('select stops at the cap before a call that would pass it', async () => {
    // One configuration (Haiku, from the environment), two cases: the first call fits, the second would pass the cap.
    const dataset: Dataset = {
      stage: 'select',
      description: 'test',
      cases: [
        { id: 'sel1', claim: CLAIM, candidates: CANDIDATES, relevance: { k1: 1 } },
        { id: 'sel2', claim: { ...CLAIM, id: 'c2' }, candidates: CANDIDATES, relevance: { k1: 1 } },
      ],
    }
    const first = estimateCallUsd(HAIKU, selectPrompt(CLAIM, CANDIDATES), 800)
    const env = { PIPELINE_SELECT_MODEL: HAIKU, PIPELINE_SELECT_EFFORT: 'low' }
    const h = harness({ dataset, replies: ['{"selected":[{"candidate_id":"k1","why":"fits"}]}'], env })
    expect(await selectMain(['--run', '--max-usd', String(first * 1.5)], h.deps)).toBe(3)
    expect(h.calls).toHaveLength(1)
  })
})

describe('real run result', () => {
  it('structure scores a reply and writes the result file under the results root', async () => {
    const h = harness({ dataset: structureDataset, replies: ['{"claims":[{"text":"Remote work lifts output.","evidence":"statistic"}]}'] })
    expect(await structureMain(['--run', '--max-usd', '1'], h.deps)).toBe(0)
    const saved = JSON.parse(readFileSync(path.join(h.deps.resultsRoot!, 'structure-2026-12-19.json'), 'utf8'))
    expect(saved.cases[0]).toMatchObject({ id: 's1', ok: true })
  })
})

describe('fix round 1', () => {
  it('keeps the completed config rows when the cap trips between configs of one case', async () => {
    // Baseline Haiku (from the environment) then Sonnet. The Haiku call fits; the Sonnet call would pass the cap.
    const haikuCost = estimateCallUsd(HAIKU, selectPrompt(CLAIM, CANDIDATES), EXPECTED_OUTPUT_TOKENS.select)
    const env = { PIPELINE_SELECT_MODEL: HAIKU, PIPELINE_SELECT_EFFORT: 'low' }
    const h = harness({ dataset: selectDataset, replies: ['{"selected":[{"candidate_id":"k1","why":"fits"}]}'], env })
    expect(await selectMain(['--run', '--max-usd', String(haikuCost * 1.2), '--config', 'anthropic:claude-sonnet-5-5:medium'], h.deps)).toBe(3)
    const saved = JSON.parse(readFileSync(path.join(h.deps.resultsRoot!, 'select-2026-12-19.json'), 'utf8'))
    expect(saved.cases).toHaveLength(1)
    expect(saved.cases[0].configs).toHaveLength(1)
    expect(saved.cases[0].configs[0]).toMatchObject({ model: HAIKU, selected: ['k1'] })
    expect(saved.cases[0].incomplete).toBe(true)
  })

  it('reports an unpriced baseline model as an error instead of throwing', async () => {
    const h = harness({ dataset: selectDataset, env: { PIPELINE_SELECT_MODEL: 'anthropic:claude-mystery-1' } })
    expect(await selectMain(['--dry-run'], h.deps)).toBe(2)
    expect(h.err.join('\n')).toContain('PIPELINE_SELECT_MODEL')
    expect(h.makeCalls).toBe(0)
  })

  it('rejects --openalex, which applies to plan only', async () => {
    const h = harness({ dataset: selectDataset })
    expect(await selectMain(['--dry-run', '--openalex'], h.deps)).toBe(2)
    expect(h.err.join('\n')).toContain('--openalex')
  })

  it('reports a plan case without sub_claims as an error instead of throwing a TypeError', async () => {
    const dataset: Dataset = {
      stage: 'plan',
      description: 'test',
      cases: [{ id: 'p1', claim: { id: 'c1', text: 'Remote work lifts output.', evidence: 'statistic', note: '', recency: 'recent' }, min_queries: 2, max_queries: 3 }],
    }
    const h = harness({ dataset })
    expect(await planMain(['--dry-run'], h.deps)).toBe(2)
    expect(h.err.join('\n')).toContain('sub_claims')
  })

  it('estimates the judge input from the same text the real judge call sends', async () => {
    const env = { PIPELINE_SELECT_MODEL: HAIKU, PIPELINE_SELECT_EFFORT: 'low' }
    const dataset: Dataset = { stage: 'select', description: 'test', cases: [{ id: 'sel1', claim: CLAIM, candidates: CANDIDATES, relevance: { k1: 1 } }] }
    const picks: Record<string, string> = { [HAIKU]: 'k1', 'anthropic:claude-sonnet-5-5': 'k2' }
    const judgePrompts: string[] = []
    const routed = (model: string): ModelCall => async (prompt) => {
      if (model === JUDGE_MODEL) {
        judgePrompts.push(prompt)
        return '{"score":3,"reason":"ok"}'
      }
      return `{"selected":[{"candidate_id":"${picks[model]}","why":"${'z'.repeat(1000)}"}]}`
    }
    const dryLines: string[] = []
    const dryDeps: Partial<HarnessDeps> = { env, dataset: () => dataset, makeCall: (_s, cfg) => routed(cfg.model), out: (l) => dryLines.push(l), err: () => {}, date: '2026-12-19', resultsRoot: mkdtempSync(path.join(os.tmpdir(), 'evals-test-')) }
    expect(await selectMain(['--dry-run', '--config', 'anthropic:claude-sonnet-5-5:medium'], dryDeps)).toBe(0)
    const dryTokens = dryLines
      .filter((l) => / judge /.test(l))
      .map((l) => Number(/~(\d+) input tokens/.exec(l)?.[1]))
    expect(dryTokens.length).toBeGreaterThan(0)

    const liveDeps: Partial<HarnessDeps> = { ...dryDeps, out: () => {}, makeCall: (_s, cfg) => routed(cfg.model) }
    expect(await selectMain(['--run', '--max-usd', '5', '--config', 'anthropic:claude-sonnet-5-5:medium'], liveDeps)).toBe(0)
    expect(judgePrompts.length).toBeGreaterThan(0)
    for (const p of judgePrompts) expect(estimateTokens(p)).toBeLessThanOrEqual(Math.max(...dryTokens))
  })
})
