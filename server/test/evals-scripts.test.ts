import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { estimateCallUsd, type Dataset, type HarnessDeps } from '../evals/shared.ts'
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
  cases: [{ id: 'sel1', claim: CLAIM, candidates: CANDIDATES, relevant_ids: ['k1'] }],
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

  it('the placeholder datasets give 0 calls and $0.0000 and never call a model', async () => {
    for (const main of [structureMain, planMain, selectMain]) {
      const h = harness()
      expect(await main(['--dry-run'], h.deps)).toBe(0)
      expect(h.makeCalls).toBe(0)
      expect(h.out.join('\n')).toContain('calls: 0')
      expect(h.out.join('\n')).toContain('estimated cost: $0.0000')
    }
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
        { id: 'sel1', claim: CLAIM, candidates: CANDIDATES, relevant_ids: ['k1'] },
        { id: 'sel2', claim: { ...CLAIM, id: 'c2' }, candidates: CANDIDATES, relevant_ids: ['k1'] },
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
