// Paired comparison of two select results on the same cases: the mean nDCG difference (A minus B) and its 95% intervals.
// Reads saved results from audit/evals/ and writes nothing. Only cases where both sides have an nDCG are compared.
// Usage (from server/): npx tsx evals/paired.ts --a <file>=<model>:<effort> --b <file>=<model>:<effort>
// Example: npx tsx evals/paired.ts --a ../audit/evals/select-2026-12-19.json=anthropic:claude-haiku-5-5:medium --b ../audit/evals/select-full-2026-12-19.json=anthropic:claude-sonnet-5-5:medium
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export type PairedSummary = {
  n: number
  meanA: number
  meanB: number
  meanDiff: number
  sdDiff: number
  // Percentile bootstrap of the mean difference: 10,000 resamples, fixed seed, so a rerun gives the same numbers.
  bootstrap: [number, number]
  // Mean difference plus or minus 1.96 standard errors, as a cross-check.
  normal: [number, number]
}

const RESAMPLES = 10000
const SEED = 20261219

// nDCG for each case under one configuration. A case with no such configuration is left out; a null nDCG stays null.
export function ndcgByCase(result: { cases: { id: string; configs: { model: string; effort: string; ndcg: number | null }[] }[] }, model: string, effort: string): Map<string, number | null> {
  const out = new Map<string, number | null>()
  for (const entry of result.cases) {
    const config = entry.configs.find((c) => c.model === model && c.effort === effort)
    if (!config) continue
    if (out.has(entry.id)) throw new Error(`case ${entry.id} appears twice`)
    out.set(entry.id, config.ndcg)
  }
  return out
}

// Small seeded generator, so the bootstrap does not depend on Math.random.
function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function pairedSummary(a: Map<string, number | null>, b: Map<string, number | null>): PairedSummary {
  const pairs: [number, number][] = []
  for (const [id, x] of a) {
    const y = b.get(id)
    if (typeof x === 'number' && typeof y === 'number') pairs.push([x, y])
  }
  const n = pairs.length
  if (n === 0) throw new Error('no case has an nDCG on both sides')
  const diffs = pairs.map(([x, y]) => x - y)
  const mean = (values: number[]) => values.reduce((s, v) => s + v, 0) / values.length
  const meanDiff = mean(diffs)
  const sdDiff = n > 1 ? Math.sqrt(diffs.reduce((s, d) => s + (d - meanDiff) ** 2, 0) / (n - 1)) : 0

  const random = mulberry32(SEED)
  const resampled: number[] = []
  for (let r = 0; r < RESAMPLES; r++) {
    let total = 0
    for (let i = 0; i < n; i++) total += diffs[Math.floor(random() * n)]
    resampled.push(total / n)
  }
  resampled.sort((x, y) => x - y)
  const at = (p: number) => resampled[Math.min(RESAMPLES - 1, Math.floor(p * RESAMPLES))]

  const se = sdDiff / Math.sqrt(n)
  return {
    n,
    meanA: mean(pairs.map(([x]) => x)),
    meanB: mean(pairs.map(([, y]) => y)),
    meanDiff,
    sdDiff,
    bootstrap: [at(0.025), at(0.975)],
    normal: [meanDiff - 1.96 * se, meanDiff + 1.96 * se],
  }
}

export type Spec = { file: string; model: string; effort: string }

// <file>=<provider>:<model>:<effort>. The effort is the last segment, so the model keeps its own colon.
export function parseSpec(text: string | undefined, flag: string): Spec {
  const eq = text?.indexOf('=') ?? -1
  const colon = text?.lastIndexOf(':') ?? -1
  const model = text && colon > eq ? text.slice(eq + 1, colon) : ''
  const effort = text && colon > eq ? text.slice(colon + 1) : ''
  if (!text || eq <= 0 || !model.includes(':') || !['low', 'medium', 'high'].includes(effort)) {
    throw new Error(`${flag} must be <file>=<provider>:<model>:<effort>, effort low, medium or high`)
  }
  return { file: text.slice(0, eq), model, effort }
}

function loadNdcg(spec: Spec) {
  const result = JSON.parse(readFileSync(path.resolve(process.cwd(), spec.file), 'utf8'))
  return ndcgByCase(result, spec.model, spec.effort)
}

export function main(argv: string[]): number {
  const flag = (name: string) => {
    const i = argv.indexOf(name)
    return i >= 0 ? argv[i + 1] : undefined
  }
  let a: Spec
  let b: Spec
  try {
    a = parseSpec(flag('--a'), '--a')
    b = parseSpec(flag('--b'), '--b')
  } catch (error) {
    console.error(String(error instanceof Error ? error.message : error))
    return 2
  }
  let s: PairedSummary
  try {
    s = pairedSummary(loadNdcg(a), loadNdcg(b))
  } catch (error) {
    // Names the file or the case problem, not a stack trace.
    console.error(`could not compare: ${error instanceof Error ? error.message : String(error)}`)
    return 1
  }
  const f = (x: number) => x.toFixed(4)
  console.log(`A: ${a.model} ${a.effort} (${a.file})`)
  console.log(`B: ${b.model} ${b.effort} (${b.file})`)
  console.log(`paired cases: ${s.n}`)
  console.log(`mean nDCG A ${f(s.meanA)}, B ${f(s.meanB)}`)
  console.log(`mean difference A minus B ${f(s.meanDiff)} (sd of differences ${f(s.sdDiff)})`)
  console.log(`95% bootstrap interval [${f(s.bootstrap[0])}, ${f(s.bootstrap[1])}] (10,000 resamples, seed ${SEED})`)
  console.log(`95% normal interval [${f(s.normal[0])}, ${f(s.normal[1])}]`)
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2))
}
