import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const script = path.join(root, 'scripts/deploy-wrapper.sh')
const SHA = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'
const PLAYBOOK = '/srv/test/ansible/deploy.yml'

// Run the wrapper with a fake ansible-playbook first on PATH. The fake appends each call's argv to a log,
// one argument per line, with a "---" line after each call, and exits with FAKE_EXIT (default 0).
// Returns the exit status, stderr, and the logged calls as arrays of arguments.
function run(args = [], env = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'deploy-wrapper-'))
  const bin = path.join(dir, 'bin')
  mkdirSync(bin)
  const log = path.join(dir, 'argv.log')
  const fake = path.join(bin, 'ansible-playbook')
  writeFileSync(fake, '#!/bin/sh\nfor a in "$@"; do printf \'%s\\n\' "$a" >> "$FAKE_LOG"; done\nprintf -- \'---\\n\' >> "$FAKE_LOG"\nexit "${FAKE_EXIT:-0}"\n')
  chmodSync(fake, 0o755)
  const base = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, FAKE_LOG: log, DEPLOY_PLAYBOOK: PLAYBOOK }
  delete base.SSH_ORIGINAL_COMMAND
  const result = spawnSync(script, args, { encoding: 'utf8', env: { ...base, ...env } })
  const calls = existsSync(log)
    ? readFileSync(log, 'utf8').split('---\n').filter(Boolean).map((call) => call.split('\n').filter(Boolean))
    : []
  rmSync(dir, { recursive: true, force: true })
  return { status: result.status, stderr: result.stderr, calls }
}

test('the wrapper exists and is executable', () => {
  assert.ok(existsSync(script), 'scripts/deploy-wrapper.sh is missing')
  assert.notEqual(statSync(script).mode & 0o111, 0, 'the wrapper needs an execute bit')
})

test('no ref is rejected with usage and exit 2, and nothing runs', () => {
  const r = run([])
  assert.equal(r.status, 2)
  assert.match(r.stderr, /usage/)
  assert.deepEqual(r.calls, [])
})

test('two arguments are rejected with exit 2, and nothing runs', () => {
  const r = run([SHA, 'production'])
  assert.equal(r.status, 2)
  assert.deepEqual(r.calls, [])
})

test('an argument with a leading dash is rejected with exit 2, and nothing runs', () => {
  const r = run(['-x'])
  assert.equal(r.status, 2)
  assert.deepEqual(r.calls, [])
})

test('a shell-metacharacter tag is rejected before anything runs', () => {
  const r = run(['prod;id'])
  assert.equal(r.status, 2)
  assert.deepEqual(r.calls, [])
})

test('a tag containing two dots in a row is rejected', () => {
  const r = run(['v1..2'])
  assert.equal(r.status, 2)
  assert.deepEqual(r.calls, [])
})

test('a 40-hex commit SHA runs ansible-playbook locally against this host with app_ref set', () => {
  const r = run([SHA])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(r.calls, [['-i', 'localhost', '-c', 'local', '-e', `app_ref=${SHA}`, PLAYBOOK]])
})

test('a tag named production is accepted and passed as app_ref', () => {
  const r = run(['production'])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(r.calls, [['-i', 'localhost', '-c', 'local', '-e', 'app_ref=production', PLAYBOOK]])
})

test('SSH_ORIGINAL_COMMAND supplies the ref when no argument is given', () => {
  const r = run([], { SSH_ORIGINAL_COMMAND: 'production' })
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(r.calls, [['-i', 'localhost', '-c', 'local', '-e', 'app_ref=production', PLAYBOOK]])
})

test('SSH_ORIGINAL_COMMAND with two tokens is rejected with exit 2, and nothing runs', () => {
  const r = run([], { SSH_ORIGINAL_COMMAND: 'production extra' })
  assert.equal(r.status, 2)
  assert.deepEqual(r.calls, [])
})

test('the exit status of ansible-playbook is propagated', () => {
  const r = run([SHA], { FAKE_EXIT: '7' })
  assert.equal(r.status, 7)
  assert.equal(r.calls.length, 1)
})
