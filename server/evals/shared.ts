// Shared harness for the eval scripts: flags, prices, the spend cap, dataset checks and the results writer.
// Nothing here reads .env or the database. Model calls go through a ModelCall passed in by the script's caller.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { callStage } from '../src/pipeline/stage.ts'
import { createModelRegistry } from '../src/pipeline/provider.ts'
import { DEFAULTS, EFFORTS, loadPipelineConfig, type Effort, type PipelineConfig, type Stage, type StageConfig } from '../src/pipeline/config.ts'
import type { JsonGet } from '../src/openalex/client.ts'
import { EVIDENCE } from '../src/pipeline/prompts.ts'

export const EVALS_DIR = path.dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = path.resolve(EVALS_DIR, '..', '..')

// Prices in USD per million tokens, for prompts up to 100k tokens. Source: the Claude pricing page, read 2026-12-19.
// A prompt over 100k tokens is priced at a different rate there; the estimate here does not model that.
export const PRICES_USD_PER_MTOK: Record<string, { input: number; output: number }> = {
  'anthropic:claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'anthropic:claude-sonnet-5-5': { input: 2, output: 10 },
  'anthropic:claude-opus-5-5': { input: 4, output: 20 },
}

// The output a call is assumed to produce, since the reply length is not known before the call. Estimates only.
export const EXPECTED_OUTPUT_TOKENS = { structure: 1500, plan: 300, select: 800, judge: 300 } as const

export type ModelCall = (prompt: string) => Promise<string>
export type Env = Record<string, string | undefined>

export type Dataset = { stage: string; description: string; cases: Record<string, unknown>[] }

export type HarnessArgs = { run: boolean; maxUsd?: number; configs: string[]; openalex: boolean; caseIds: string[]; noBaseline: boolean }
export type ParsedArgs = { ok: true; args: HarnessArgs } | { ok: false; message: string }

// Everything a script touches from outside. main() takes overrides; tests replace the model call and the dataset.
export type HarnessDeps = {
  env: Env
  makeCall: (stage: Stage, config: StageConfig) => ModelCall
  dataset?: (stage: Stage) => Dataset
  openAlexGet?: JsonGet
  out: (line: string) => void
  err: (line: string) => void
  date: string
  resultsRoot: string
}

export function defaultDeps(overrides: Partial<HarnessDeps> = {}): HarnessDeps {
  return {
    env: process.env,
    makeCall: realModelCall,
    out: (line) => console.log(line),
    err: (line) => console.error(line),
    date: new Date().toISOString().slice(0, 10),
    resultsRoot: path.join(REPO_ROOT, 'audit', 'evals'),
    ...overrides,
  }
}

// The real call: the pipeline's stage machinery with no cache option, so every call is fresh and model_cache is never used.
// The API key is read by the Anthropic SDK from the environment, not by this code.
export function realModelCall(stage: Stage, config: StageConfig): ModelCall {
  const registry = createModelRegistry({})
  const pipeline: PipelineConfig = { structure: config, plan: config, select: config }
  // maxRetries 0: an SDK retry would be a paid call the guard did not reserve.
  return async (prompt) => (await callStage(stage, prompt, { config: pipeline, registry, maxRetries: 0 })).text
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4)
}

export function priceFor(model: string): { input: number; output: number } {
  const price = PRICES_USD_PER_MTOK[model]
  if (!price) throw new Error(`no price for ${model}; add it to PRICES_USD_PER_MTOK in server/evals/shared.ts`)
  return price
}

// Names the environment variable that chose an unpriced model, so the error points at the setting to change.
export function requirePriced(variable: string, model: string): void {
  if (!PRICES_USD_PER_MTOK[model]) {
    throw new Error(`${variable} is ${model}, which has no price in server/evals/shared.ts; add a price there or set ${variable} to a priced model`)
  }
}

export function estimateCallUsd(model: string, prompt: string, outputTokens: number): number {
  const price = priceFor(model)
  return (estimateTokens(prompt) * price.input + outputTokens * price.output) / 1_000_000
}

const MONEY = /^\d+(\.\d+)?$/

export function parseHarnessArgs(argv: string[]): ParsedArgs {
  let values: Record<string, string | boolean | (string | boolean)[] | undefined>
  try {
    values = parseArgs({
      args: argv,
      strict: true,
      allowPositionals: false,
      options: {
        run: { type: 'boolean' },
        'dry-run': { type: 'boolean' },
        'max-usd': { type: 'string' },
        config: { type: 'string', multiple: true },
        openalex: { type: 'boolean' },
        case: { type: 'string', multiple: true },
        'no-baseline': { type: 'boolean' },
      },
    }).values
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
  if (values.run && values['dry-run']) return fail('use --run or --dry-run, not both')

  let maxUsd: number | undefined
  if (values['max-usd'] !== undefined) {
    const raw = String(values['max-usd'])
    if (!MONEY.test(raw) || Number(raw) <= 0) return fail('--max-usd must be a positive amount of US dollars, for example --max-usd 2')
    maxUsd = Number(raw)
  }
  if (values.run && maxUsd === undefined) {
    return fail('a real run needs both --run and --max-usd <n>. The run makes paid model calls and stops before one that would pass the cap. Nothing was called.')
  }
  const configs = Array.isArray(values.config) ? values.config.map(String) : []
  const caseIds = Array.isArray(values.case) ? values.case.map(String) : []
  const noBaseline = values['no-baseline'] === true
  if (noBaseline && configs.length === 0) return fail('--no-baseline needs at least one --config, or there is nothing to run')
  return { ok: true, args: { run: values.run === true, maxUsd, configs, openalex: values.openalex === true, caseIds, noBaseline } }
}

function fail(message: string): ParsedArgs {
  return { ok: false, message }
}

// provider:model:effort, for example anthropic:claude-haiku-5-5:low.
export function parseConfigFlag(raw: string): { ok: true; config: StageConfig } | { ok: false; message: string } {
  const parts = raw.split(':')
  if (parts.length !== 3 || parts.some((p) => p === '')) {
    return { ok: false, message: `--config must be provider:model:effort, for example anthropic:claude-haiku-5-5:low (got ${raw})` }
  }
  const [provider, model, effort] = parts
  if (!EFFORTS.includes(effort)) return { ok: false, message: `--config effort must be low, medium or high (got ${effort})` }
  const id = `${provider}:${model}`
  if (!PRICES_USD_PER_MTOK[id]) return { ok: false, message: `--config model ${id} has no price in server/evals/shared.ts` }
  return { ok: true, config: { model: id, effort: effort as Effort } }
}

// Select configurations: the baseline first (from PIPELINE_SELECT_* when either is set, else DEFAULTS), then each --config once.
// With noBaseline, the baseline is left out: only the --config values run, so a model can be tested without a second call per case.
export function selectConfigs(env: Env, flags: string[], noBaseline = false): StageConfig[] {
  const baseline = env.PIPELINE_SELECT_MODEL || env.PIPELINE_SELECT_EFFORT ? loadPipelineConfig(env).select : DEFAULTS.select
  if (!noBaseline) requirePriced('PIPELINE_SELECT_MODEL', baseline.model)
  const configs: StageConfig[] = noBaseline ? [] : [baseline]
  for (const flag of flags) {
    const parsed = parseConfigFlag(flag)
    if (!parsed.ok) throw new Error(parsed.message)
    configs.push(parsed.config)
  }
  const seen = new Set<string>()
  return configs.filter((c) => {
    const key = `${c.model} ${c.effort}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

// Spend guard. reserve adds the estimate of one call, or throws CapReached and adds nothing when the total would pass maxUsd.
export class CapReached extends Error {
  maxUsd: number
  spentUsd: number
  constructor(maxUsd: number, spentUsd: number) {
    super(`the next call would pass --max-usd ${maxUsd} (estimated spend so far $${spentUsd.toFixed(4)})`)
    this.name = 'CapReached'
    this.maxUsd = maxUsd
    this.spentUsd = spentUsd
  }
}

export const CAP_TOLERANCE_USD = 1e-9

export class SpendGuard {
  maxUsd: number
  spentUsd: number
  constructor(maxUsd: number) {
    this.maxUsd = maxUsd
    this.spentUsd = 0
  }
  reserve(estimateUsd: number): void {
    // The tolerance stops float sums (three reservations of 0.1 against 0.3) from refusing an exact fit.
    if (this.spentUsd + estimateUsd > this.maxUsd + CAP_TOLERANCE_USD) throw new CapReached(this.maxUsd, this.spentUsd)
    this.spentUsd += estimateUsd
  }
}

// Reserves the call's estimate, then makes it. Every model call in the harness goes through here.
export async function guardedCall(guard: SpendGuard, call: ModelCall, model: string, prompt: string, outputTokens: number): Promise<string> {
  guard.reserve(estimateCallUsd(model, prompt, outputTokens))
  return call(prompt)
}

// Optional fields that do not make a case a placeholder. A case with TODO only here still runs; the field is treated as unlabelled.
export const OPTIONAL_FIELDS: Partial<Record<Stage, readonly string[]>> = {
  structure: ['expected_evidence'],
  plan: ['key_terms'],
}

// A case is a placeholder, and is skipped, when any value other than its id (and, for a stage, its optional fields) is or holds the string TODO.
export function isTodoCase(item: Record<string, unknown>, stage?: Stage): boolean {
  const ignored = new Set(['id', ...(stage ? (OPTIONAL_FIELDS[stage] ?? []) : [])])
  return Object.entries(item).some(([key, value]) => !ignored.has(key) && containsTodo(value))
}

function containsTodo(value: unknown): boolean {
  if (value === 'TODO') return true
  if (Array.isArray(value)) return value.some(containsTodo)
  if (typeof value === 'object' && value !== null) return Object.values(value).some(containsTodo)
  return false
}

type FieldType = 'string' | 'number' | 'array' | 'object'
const SHAPES: Record<Stage, Record<string, FieldType>> = {
  structure: { id: 'string', text: 'string', min_claims: 'number', max_claims: 'number' },
  plan: { id: 'string', claim: 'object', min_queries: 'number', max_queries: 'number' },
  select: { id: 'string', claim: 'object', candidates: 'array', relevance: 'object' },
}

// The grades a relevance map may give a candidate. A candidate missing from the map counts as 0.
export const GRADES: readonly number[] = [1, 0.75, 0.5, 0.25, 0]

// Checks a parsed dataset file. A field holds its documented type or the string TODO; any other value is an error.
export function validateDataset(raw: unknown, stage: Stage): Dataset {
  const problems: string[] = []
  const file = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  if (file.stage !== stage) problems.push(`stage must be "${stage}"`)
  if (typeof file.description !== 'string') problems.push('description must be a string')
  if (!Array.isArray(file.cases)) problems.push('cases must be an array')
  const cases = Array.isArray(file.cases) ? file.cases : []
  cases.forEach((c, i) => {
    if (typeof c !== 'object' || c === null || Array.isArray(c)) {
      problems.push(`case ${i} must be an object`)
      return
    }
    const item = c as Record<string, unknown>
    for (const [field, type] of Object.entries(SHAPES[stage])) {
      if (!(field in item)) {
        problems.push(`case ${i} is missing ${field}`)
        continue
      }
      const value = item[field]
      if (value === 'TODO') continue
      // Counts and ranges cannot be negative, and a structure text cannot be blank.
      if (typeof value === 'number' && value < 0) problems.push(`case ${i} ${field} must not be negative`)
      if (field === 'text' && typeof value === 'string' && value.trim() === '') problems.push(`case ${i} text must not be blank`)
      const ok =
        type === 'array' ? Array.isArray(value) : type === 'object' ? typeof value === 'object' && value !== null && !Array.isArray(value) : typeof value === type
      if (!ok) problems.push(`case ${i} field ${field} must be ${type} or "TODO"`)
    }
    // expected_evidence (structure): labels from the allowed set, or TODO for the whole field. Not scored automatically.
    if (stage === 'structure' && item.expected_evidence !== undefined && item.expected_evidence !== 'TODO') {
      const labels = Object.keys(EVIDENCE)
      if (!Array.isArray(item.expected_evidence)) {
        problems.push(`case ${i} expected_evidence must be an array of evidence labels or "TODO"`)
      } else {
        for (const label of item.expected_evidence) {
          if (typeof label !== 'string' || !labels.includes(label)) {
            problems.push(`case ${i} expected_evidence label ${JSON.stringify(label)} is not an allowed evidence label (${labels.join(', ')})`)
          }
        }
      }
    }
    // key_terms (plan): non-empty strings, or TODO for the whole field.
    if (stage === 'plan' && item.key_terms !== undefined && item.key_terms !== 'TODO') {
      const terms = item.key_terms
      if (!Array.isArray(terms) || terms.length === 0) {
        problems.push(`case ${i} key_terms must be a non-empty array of strings, or "TODO" as the whole field`)
      } else if (terms.includes('TODO')) {
        problems.push(`case ${i} key_terms may hold "TODO" only as the whole field, not inside a list`)
      } else if (!terms.every((t) => typeof t === 'string' && t.trim() !== '')) {
        problems.push(`case ${i} key_terms must be an array of non-empty strings or "TODO"`)
      }
    }
    // A labelled select case needs candidates to pick from. A placeholder (TODO) case may have none.
    if (stage === 'select' && Array.isArray(item.candidates) && item.candidates.length === 0 && !isTodoCase(item, 'select')) {
      problems.push(`case ${i} candidates must not be empty in a labelled select case`)
    }
    // A select candidate needs a string id, and no id may repeat within the case.
    if (stage === 'select' && Array.isArray(item.candidates)) {
      const seen = new Set<string>()
      item.candidates.forEach((x, j) => {
        const id = (x as { id?: unknown } | null)?.id
        if (typeof id !== 'string') {
          problems.push(`case ${i} candidate ${j} needs a string id`)
          return
        }
        if (seen.has(id)) problems.push(`case ${i} candidate list repeats id ${id}`)
        seen.add(id)
      })
    }
    // A select relevance map names candidates only, and each grade is one of GRADES.
    if (stage === 'select' && typeof item.relevance === 'object' && item.relevance !== null && Array.isArray(item.candidates)) {
      const ids = new Set(item.candidates.map((x) => String((x as { id?: unknown } | null)?.id)))
      for (const [id, grade] of Object.entries(item.relevance as Record<string, unknown>)) {
        if (!ids.has(id)) problems.push(`case ${i} relevance names ${id}, which is not one of its candidates`)
        if (!GRADES.includes(grade as number)) problems.push(`case ${i} relevance grade for ${id} must be one of 1, 0.75, 0.5, 0.25 or 0`)
      }
    }
    // The plan prompt reads the claim's sub_claims, so a plan claim must carry them as an array (or TODO).
    if (stage === 'plan' && typeof item.claim === 'object' && item.claim !== null) {
      const subClaims = (item.claim as Record<string, unknown>).sub_claims
      if (subClaims === undefined) problems.push(`case ${i} claim is missing sub_claims`)
      else if (subClaims !== 'TODO' && !Array.isArray(subClaims)) problems.push(`case ${i} claim sub_claims must be an array or "TODO"`)
      else if (Array.isArray(subClaims)) {
        subClaims.forEach((entry, j) => {
          if (typeof entry !== 'string' || !entry.trim()) problems.push(`case ${i} claim sub_claims entry ${j} must be a non-empty string`)
          else if (entry.trim() === 'TODO') problems.push(`case ${i} claim sub_claims has TODO inside its list; use "TODO" as the whole field`)
        })
      }
    }
  })
  if (problems.length) throw new Error(`dataset ${stage} does not match its shape: ${problems.join('; ')}`)
  return { stage: String(file.stage), description: String(file.description), cases: cases as Record<string, unknown>[] }
}

export function loadDatasetFile(stage: Stage): Dataset {
  const raw = JSON.parse(readFileSync(path.join(EVALS_DIR, 'datasets', `${stage}.json`), 'utf8')) as unknown
  return validateDataset(raw, stage)
}

export function resultsPath(stage: string, date: string, root: string = path.join(REPO_ROOT, 'audit', 'evals')): string {
  return path.join(root, `${stage}-${date}.json`)
}

export function writeResults(file: string, payload: unknown): void {
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(payload, null, 2) + '\n')
}

export type RunResult = {
  stage: string
  cfg: unknown
  guard: SpendGuard
  stopped: boolean
  results: Record<string, unknown>[]
  maxUsd: number
  summary: Record<string, unknown>
}

// Writes the results file from the run so far. Called after every completed call, so a run that stops or is killed keeps its record.
// A results write that failed. The run stops before any further paid call.
export class ResultsWriteError extends Error {}

// Exit code for a run that stopped because a results write failed.
export const WRITE_FAILED = 1

// A real run refuses to start when today's results file for its stage exists, so an earlier run's record is never overwritten.
export function refuseOverwrite(deps: HarnessDeps, stage: string): number | undefined {
  const file = resultsPath(stage, deps.date, deps.resultsRoot)
  if (!existsSync(file)) return undefined
  deps.err(`${file} already exists: a real run would overwrite that run's results. Move or delete the file, then run again.`)
  return 2
}

export function saveRun(deps: HarnessDeps, run: RunResult): string {
  const file = resultsPath(run.stage, deps.date, deps.resultsRoot)
  try {
    writeRunFile(file, run, deps)
  } catch (error) {
    throw new ResultsWriteError(`could not write results to ${file}: ${error instanceof Error ? error.message : String(error)}`)
  }
  return file
}

// Saves the run and returns WRITE_FAILED instead of throwing, so a script can return a clean exit code.
export function saveOrFail(deps: HarnessDeps, run: RunResult): number | undefined {
  try {
    saveRun(deps, run)
    return undefined
  } catch (error) {
    if (error instanceof ResultsWriteError) {
      deps.err(error.message)
      return WRITE_FAILED
    }
    throw error
  }
}

function writeRunFile(file: string, run: RunResult, deps: HarnessDeps): void {
  writeResults(file, {
    stage: run.stage,
    date: deps.date,
    maxUsd: run.maxUsd,
    spentEstimateUsd: Number(run.guard.spentUsd.toFixed(6)),
    stoppedAtCap: run.stopped,
    config: run.cfg,
    cases: run.results,
    summary: run.summary,
  })
}

// Writes the results file and the summary. Exit 3 when the run stopped at the cap; the results so far are kept.
export function finish(deps: HarnessDeps, run: RunResult): number {
  const failed = saveOrFail(deps, run)
  if (failed !== undefined) return failed
  const file = resultsPath(run.stage, deps.date, deps.resultsRoot)
  deps.out(`${run.stage} run: ${run.results.length} case(s) called, estimated spend $${run.guard.spentUsd.toFixed(4)}`)
  deps.out(`summary: ${JSON.stringify(run.summary)}`)
  deps.out(`results: ${file}`)
  if (run.stopped) {
    deps.err(`stopped before a call that would pass --max-usd ${run.maxUsd} (estimated spend $${run.guard.spentUsd.toFixed(4)}); the results so far are written`)
    return 3
  }
  return 0
}

// One model call a run would make, for the dry-run report. worstCase marks judge calls that happen only on disagreement.
export type PlannedCall = { caseId: string; label: string; model: string; prompt: string; outputTokens: number; worstCase?: boolean }

export function printDryRun(stage: Stage, planned: PlannedCall[], info: { skipped: number }, args: HarnessArgs, deps: HarnessDeps): void {
  const total = planned.reduce((sum, p) => sum + estimateCallUsd(p.model, p.prompt, p.outputTokens), 0)
  const judge = planned.filter((p) => p.worstCase).length
  deps.out(`${stage} dry run: ${planned.length - judge} call(s) planned, ${info.skipped} case(s) skipped as TODO`)
  for (const p of planned) {
    deps.out(`  ${p.caseId} ${p.label} ${p.model} ~${estimateTokens(p.prompt)} input tokens, ${p.outputTokens} output assumed`)
  }
  deps.out(`calls: ${planned.length - judge}${judge ? ` (judge: up to ${judge}, only where select configurations disagree)` : ''}`)
  deps.out(`estimated cost: $${total.toFixed(4)} (USD; estimate from chars/4 and assumed output tokens)`)
  if (args.maxUsd !== undefined) {
    deps.out(total <= args.maxUsd ? `within --max-usd ${args.maxUsd}` : `exceeds --max-usd ${args.maxUsd}: a real run would stop before the call that passes it`)
  }
  deps.out('no model call was made (dry run; pass --run --max-usd <n> to call)')
}
