import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Dataset, HarnessDeps, ModelCall } from '../evals/shared.ts'
import { main as structureMain } from '../evals/structure.ts'
import { main as planMain } from '../evals/plan.ts'
import { main as selectMain } from '../evals/select.ts'
import type { Claim } from '../src/pipeline/claims.ts'

const HAIKU = 'anthropic:claude-haiku-5-5'
const SONNET = 'anthropic:claude-sonnet-5-5'
const DATE = '2026-12-19'
const CLAIM: Claim = { id: 'c1', text: 'Remote work lifts output.', evidence: 'statistic', note: '', recency: 'recent', sub_claims: [] }
const SELECT_REPLY = '{"selected":[{"candidate_id":"k1","why":"because"}]}'

type Run = { deps: Partial<HarnessDeps>; paid: string[]; err: string[]; resultsRoot: string }

// A harness whose every paid call is recorded by model. The judge model gets a valid verdict; other calls get the reply for their stage.
function run(dataset: Dataset, reply: string, resultsRoot = mkdtempSync(path.join(os.tmpdir(), 'evals-r11-'))): Run {
  const r: Run = { deps: {}, paid: [], err: [], resultsRoot }
  r.deps = {
    env: { PIPELINE_SELECT_MODEL: HAIKU, PIPELINE_SELECT_EFFORT: 'low' },
    dataset: () => dataset,
    makeCall: (_stage, cfg) => {
      const call: ModelCall = async (prompt) => {
        r.paid.push(cfg.model)
        if (cfg.model.endsWith('opus-5-5')) return '{"score":4,"reason":"ok"}'
        return reply
      }
      return call
    },
    out: () => {},
    err: (line) => r.err.push(line),
    date: DATE,
    resultsRoot,
  }
  return r
}

const structureDataset: Dataset = {
  stage: 'structure',
  description: 'test',
  cases: [
    { id: 's1', text: 'Remote work lifts output.', min_claims: 1, max_claims: 3 },
    { id: 's2', text: 'Commutes cost time.', min_claims: 1, max_claims: 3 },
  ],
}
const planDataset: Dataset = {
  stage: 'plan',
  description: 'test',
  cases: [
    { id: 'p1', claim: CLAIM, min_queries: 1, max_queries: 3 },
    { id: 'p2', claim: { ...CLAIM, id: 'c2', text: 'Commutes cost time.' }, min_queries: 1, max_queries: 3 },
  ],
}
const selectDataset: Dataset = {
  stage: 'select',
  description: 'test',
  cases: [
    { id: 'sel1', claim: CLAIM, candidates: [{ id: 'k1' }, { id: 'k2' }], relevance: { k1: 1 } },
    { id: 'sel2', claim: { ...CLAIM, id: 'c2', text: 'Office noise hurts focus.' }, candidates: [{ id: 'k1' }, { id: 'k2' }], relevance: { k1: 1 } },
  ],
}

// Item 1: a real run refuses to start when today's results file for its stage already exists.
describe('round 11: a real run does not overwrite an existing results file', () => {
  it.each([
    ['structure', (r: Run) => structureMain(['--run', '--max-usd', '5'], r.deps), structureDataset, '{"claims":[]}'],
    ['plan', (r: Run) => planMain(['--run', '--max-usd', '5'], r.deps), planDataset, '{"queries":[]}'],
    ['select', (r: Run) => selectMain(['--run', '--max-usd', '5', '--config', `${HAIKU}:low`], r.deps), selectDataset, SELECT_REPLY],
  ])('%s exits 2, names the file, makes no paid call and leaves the file unchanged', async (stage, start, dataset, reply) => {
    const r = run(dataset, reply)
    const file = path.join(r.resultsRoot, `${stage}-${DATE}.json`)
    writeFileSync(file, 'FIRST RUN')
    expect(await start(r)).toBe(2)
    expect(r.paid).toHaveLength(0)
    expect(readFileSync(file, 'utf8')).toBe('FIRST RUN')
    expect(r.err.join('\n')).toContain(file)
  })
})

// A results root that is a regular file, so every write to it fails.
function unwritableRoot(): string {
  const file = path.join(mkdtempSync(path.join(os.tmpdir(), 'evals-r11-')), 'not-a-directory')
  writeFileSync(file, 'x')
  return file
}

// Item 2: a failed results write stops the select run before the next paid call.
describe('round 11: a failed results write stops the run', () => {
  it('select makes no further paid call after the write fails, and exits 1', async () => {
    const r = run(selectDataset, SELECT_REPLY, unwritableRoot())
    expect(await selectMain(['--run', '--max-usd', '5', '--config', `${HAIKU}:low`], r.deps)).toBe(1)
    expect(r.paid).toHaveLength(1)
    expect(r.err.join('\n')).toContain('could not write')
  })

  // Item 7: structure and plan return a clean exit code when a write fails, instead of rejecting.
  it('structure returns 1 and makes no further paid call after the write fails', async () => {
    const r = run(structureDataset, '{"claims":[]}', unwritableRoot())
    expect(await structureMain(['--run', '--max-usd', '5'], r.deps)).toBe(1)
    expect(r.paid).toHaveLength(1)
  })

  it('plan returns 1 and makes no further paid call after the write fails', async () => {
    const r = run(planDataset, '{"queries":[]}', unwritableRoot())
    expect(await planMain(['--run', '--max-usd', '5'], r.deps)).toBe(1)
    expect(r.paid).toHaveLength(1)
  })
})

// Item 4: a configuration whose call failed is not a disagreement; its case is marked errored and left out of the agreement rate.
describe('round 11: a failed configuration is not a disagreement', () => {
  it('leaves an errored case out of the agreement denominator and marks it', async () => {
    const r = run(selectDataset, SELECT_REPLY)
    const base = r.deps.makeCall!
    r.deps.makeCall = (stage, cfg) => {
      const call = base(stage, cfg)
      return async (prompt) => {
        if (cfg.model === SONNET && prompt.includes('Office noise')) throw new Error('upstream 500')
        return call(prompt)
      }
    }
    expect(await selectMain(['--run', '--max-usd', '5', '--config', `${HAIKU}:low`, '--config', `${SONNET}:medium`], r.deps)).toBe(0)
    const saved = JSON.parse(readFileSync(path.join(r.resultsRoot, `select-${DATE}.json`), 'utf8'))
    expect(saved.cases.find((c: { id: string }) => c.id === 'sel2')).toMatchObject({ errored: true })
    expect(saved.summary.agreementRate).toBe(1)
    expect(saved.summary.cases).toBe(1)
  })
})
