import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  CapReached,
  SpendGuard,
  estimateCallUsd,
  isTodoCase,
  parseConfigFlag,
  parseHarnessArgs,
  resultsPath,
  selectConfigs,
  validateDataset,
} from '../evals/shared.ts'
import { DEFAULTS } from '../src/pipeline/config.ts'

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..')

describe('parseHarnessArgs', () => {
  it('is a dry run when no mode flag is given', () => {
    const r = parseHarnessArgs([])
    expect(r).toEqual({ ok: true, args: { run: false, maxUsd: undefined, configs: [], openalex: false, caseIds: [], noBaseline: false } })
  })

  it('--no-baseline keeps only the --config values and needs at least one', () => {
    expect(parseHarnessArgs(['--dry-run', '--no-baseline']).ok).toBe(false)
    const r = parseHarnessArgs(['--dry-run', '--no-baseline', '--config', 'anthropic:claude-haiku-5-5:medium'])
    expect(r.ok && r.args.noBaseline).toBe(true)
  })

  it('collects repeatable --case ids and defaults to none', () => {
    expect(parseHarnessArgs([]).ok && (parseHarnessArgs([]) as { args: { caseIds: string[] } }).args.caseIds).toEqual([])
    const r = parseHarnessArgs(['--dry-run', '--case', 'sel11', '--case', 'sel15'])
    expect(r).toEqual({ ok: true, args: { run: false, maxUsd: undefined, configs: [], openalex: false, caseIds: ['sel11', 'sel15'], noBaseline: false } })
  })

  it('refuses --run without --max-usd and names both flags', () => {
    const r = parseHarnessArgs(['--run'])
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.message).toContain('--run')
      expect(r.message).toContain('--max-usd')
    }
  })

  it('accepts --run with a positive --max-usd', () => {
    const r = parseHarnessArgs(['--run', '--max-usd', '2.5'])
    expect(r).toMatchObject({ ok: true, args: { run: true, maxUsd: 2.5 } })
  })

  it('rejects a non-positive or non-numeric cap', () => {
    expect(parseHarnessArgs(['--max-usd', '0']).ok).toBe(false)
    expect(parseHarnessArgs(['--max-usd', '-1']).ok).toBe(false)
    expect(parseHarnessArgs(['--max-usd', 'lots']).ok).toBe(false)
  })

  it('rejects --run together with --dry-run', () => {
    expect(parseHarnessArgs(['--run', '--dry-run', '--max-usd', '1']).ok).toBe(false)
  })

  it('collects repeated --config flags', () => {
    const r = parseHarnessArgs(['--config', 'anthropic:claude-haiku-5-5:low', '--config', 'anthropic:claude-sonnet-5-5:medium'])
    expect(r).toMatchObject({ ok: true, args: { configs: ['anthropic:claude-haiku-5-5:low', 'anthropic:claude-sonnet-5-5:medium'] } })
  })
})

describe('parseConfigFlag', () => {
  it('reads provider:model:effort', () => {
    expect(parseConfigFlag('anthropic:claude-haiku-5-5:low')).toEqual({
      ok: true,
      config: { model: 'anthropic:claude-haiku-5-5', effort: 'low' },
    })
  })

  it('refuses a bad shape, a bad effort and a model with no price', () => {
    expect(parseConfigFlag('claude-haiku-5-5').ok).toBe(false)
    expect(parseConfigFlag('anthropic:claude-haiku-5-5:max').ok).toBe(false)
    expect(parseConfigFlag('anthropic:claude-mystery-1:low').ok).toBe(false)
  })
})

describe('selectConfigs', () => {
  it('starts with the DEFAULTS select configuration when no PIPELINE_SELECT_* is set', () => {
    expect(selectConfigs({}, [])).toEqual([DEFAULTS.select])
  })

  it('with noBaseline, runs only the --config values and never the baseline', () => {
    const configs = selectConfigs({}, ['anthropic:claude-haiku-5-5:medium'], true)
    expect(configs).toEqual([{ model: 'anthropic:claude-haiku-5-5', effort: 'medium' }])
  })

  it('starts with the process.env baseline when PIPELINE_SELECT_* is set, and adds --config flags once each', () => {
    const env = { PIPELINE_SELECT_MODEL: 'anthropic:claude-sonnet-5-5', PIPELINE_SELECT_EFFORT: 'medium' }
    const configs = selectConfigs(env, ['anthropic:claude-haiku-5-5:low', 'anthropic:claude-sonnet-5-5:medium'])
    expect(configs).toEqual([
      { model: 'anthropic:claude-sonnet-5-5', effort: 'medium' },
      { model: 'anthropic:claude-haiku-5-5', effort: 'low' },
    ])
  })
})

describe('estimateCallUsd', () => {
  it('prices input and output tokens per million from the price table', () => {
    // 1000 chars is 250 tokens by chars/4. Haiku 5.5 is $0.10 in and $0.50 out per million.
    const usd = estimateCallUsd('anthropic:claude-haiku-5-5', 'x'.repeat(1000), 1000)
    expect(usd).toBeCloseTo((250 * 0.1 + 1000 * 0.5) / 1_000_000, 12)
  })

  it('throws for a model with no price', () => {
    expect(() => estimateCallUsd('anthropic:claude-mystery-1', 'hi', 10)).toThrow(/no price/)
  })
})

describe('SpendGuard', () => {
  it('adds calls that stay within the cap and stops before one that would pass it', () => {
    const guard = new SpendGuard(1)
    guard.reserve(0.6)
    expect(() => guard.reserve(0.5)).toThrow(CapReached)
    expect(guard.spentUsd).toBeCloseTo(0.6, 12)
  })
})

describe('datasets', () => {
  it('validates the shape and recognises TODO placeholders', () => {
    const placeholder = {
      stage: 'structure',
      description: 'd',
      cases: [{ id: 'TODO', text: 'TODO', min_claims: 'TODO', max_claims: 'TODO' }],
    }
    const dataset = validateDataset(placeholder, 'structure')
    expect(dataset.cases.map((c) => isTodoCase(c))).toEqual([true])
  })

  it('rejects a file whose stage does not match, and a case missing a field', () => {
    expect(() => validateDataset({ stage: 'plan', description: 'd', cases: [] }, 'structure')).toThrow(/stage/)
    expect(() => validateDataset({ stage: 'structure', description: 'd', cases: [{ id: 'a', text: 'x' }] }, 'structure')).toThrow(/min_claims/)
  })

  it('treats a filled case as not TODO', () => {
    expect(isTodoCase({ id: 's1', text: 'Remote work lifts output.', min_claims: 1, max_claims: 3 })).toBe(false)
  })
})

describe('resultsPath', () => {
  it('puts results under audit/evals/ with the stage and date in the name, in a git-ignored path', () => {
    const file = resultsPath('structure', '2026-12-19')
    const relative = path.relative(REPO_ROOT, file).split(path.sep).join('/')
    expect(relative).toBe('audit/evals/structure-2026-12-19.json')
    // git check-ignore exits 0 when the path is ignored.
    expect(() => execFileSync('git', ['check-ignore', '-q', relative], { cwd: REPO_ROOT })).not.toThrow()
  })
})

describe('fix round 4: cap float tolerance and dataset description', () => {
  it('fits three reservations of 0.1 under a 0.3 cap, then refuses a fourth', () => {
    const guard = new SpendGuard(0.3)
    guard.reserve(0.1)
    guard.reserve(0.1)
    guard.reserve(0.1)
    expect(() => guard.reserve(0.1)).toThrow(CapReached)
  })
})
