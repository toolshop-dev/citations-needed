import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const script = path.join(root, 'scripts', 'env-check.mjs')
const hint = 'Copy the new key from .env.example into .env, keeping the value you set.'

// Runs the checker against scratch files. Each test writes its own .env.example and .env
// into a fresh scratch directory and removes it afterwards, so the real .env is never read.
function withScratch(exampleText, envText, run) {
  const dir = mkdtempSync(path.join(tmpdir(), 'env-check-'))
  try {
    const example = path.join(dir, '.env.example')
    const env = path.join(dir, '.env')
    writeFileSync(example, exampleText)
    if (envText !== undefined) writeFileSync(env, envText)
    return run({ dir, example, env })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function check(example, env) {
  return spawnSync('node', [script, '--example', example, '--env', env], { encoding: 'utf8' })
}

test('names a missing key and exits 1', () => {
  withScratch('# comment\nALPHA=\nBETA=\nGAMMA=\n', 'ALPHA=one\nGAMMA=three\n', ({ example, env }) => {
    const result = check(example, env)
    assert.equal(result.status, 1, result.stderr)
    assert.match(result.stdout, /^missing from \.env: BETA$/m)
    assert.ok(result.stdout.includes(hint), result.stdout)
  })
})

test('exits 0 and counts the keys when every key is present', () => {
  withScratch('# comment\nALPHA=\nBETA=\nGAMMA=\n', 'ALPHA=one\nBETA=two\nGAMMA=three\n', ({ example, env }) => {
    const result = check(example, env)
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.ok(result.stdout.includes('.env has every key in .env.example (3 keys)'), result.stdout)
  })
})

test('a key present with an empty value counts as present', () => {
  withScratch('ALPHA=\nOPTIONAL=\n', 'ALPHA=one\nOPTIONAL=\n', ({ example, env }) => {
    const result = check(example, env)
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.ok(result.stdout.includes('(2 keys)'), result.stdout)
  })
})

test('a value containing = is parsed by its name only', () => {
  // The name is the text before the first =, so a DSN-style value must not hide the key or add a fake one.
  withScratch('DATABASE_URL=\nBETA=\n', 'DATABASE_URL=postgres://u:p=q@host/db?x=y\nBETA=a=b=c\n', ({ example, env }) => {
    const result = check(example, env)
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.ok(result.stdout.includes('(2 keys)'), result.stdout)
  })
})

test('a stale .env: names the missing key and never prints a value', () => {
  const secret = 'SECRET-VALUE-123'
  withScratch('WORKOS_API_KEY=\nWORKOS_CLIENT_ID=\nPORT=\n', `WORKOS_API_KEY=${secret}\nPORT=3000\n`, ({ example, env }) => {
    const result = check(example, env)
    assert.equal(result.status, 1, result.stderr)
    assert.match(result.stdout, /^missing from \.env: WORKOS_CLIENT_ID$/m)
    assert.ok(!result.stdout.includes(secret), 'stdout must not contain the secret value')
    assert.ok(!result.stderr.includes(secret), 'stderr must not contain the secret value')
    assert.ok(!result.stdout.includes('3000'), 'stdout must not contain any other value')
  })
})

test('a missing .env file is reported by path and exits 1', () => {
  withScratch('ALPHA=\n', undefined, ({ example, dir }) => {
    const env = path.join(dir, 'absent.env')
    const result = check(example, env)
    assert.equal(result.status, 1, result.stderr)
    assert.ok(result.stdout.includes(`no .env at ${env}`), result.stdout)
  })
})

test('package.json has an env:check script', () => {
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
  assert.equal(pkg.scripts['env:check'], 'node scripts/env-check.mjs')
})

test('README has the worker worktrees section with the required facts', () => {
  const readme = readFileSync(path.join(root, 'README.md'), 'utf8')
  const start = readme.indexOf('## Worker worktrees and .env')
  assert.notEqual(start, -1, 'missing heading')
  const next = readme.indexOf('\n## ', start + 1)
  const section = readme.slice(start, next === -1 ? undefined : next)
  assert.match(section, /inky/)
  assert.match(section, /main checkout/)
  assert.match(section, /never committed/)
  assert.match(section, /npm run env:check/)
  assert.match(section, /--shared/)
})
