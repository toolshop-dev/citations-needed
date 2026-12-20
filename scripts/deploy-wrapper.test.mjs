import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const script = path.join(root, 'scripts/deploy-wrapper.sh')
const SHA = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'

// Run the wrapper with a fake ansible-playbook first on PATH. The fake appends each call's argv to a log,
// one argument per line, with a "---" line after each call, writes its ANSIBLE_CONFIG to a second log,
// and exits with FAKE_EXIT (default 0).
// The fixture is a temp repo layout: ansible/deploy.yml, ansible/group_vars/all.yml, ansible/ansible.cfg.
// Returns the exit status, stderr, the logged calls, the logged ANSIBLE_CONFIG, and the fixture's ansible dir.
function run(args = [], env = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'deploy-wrapper-'))
  const bin = path.join(dir, 'bin')
  const ansibleDir = path.join(dir, 'ansible')
  mkdirSync(bin)
  mkdirSync(path.join(ansibleDir, 'group_vars'), { recursive: true })
  writeFileSync(path.join(ansibleDir, 'deploy.yml'), '---\n')
  writeFileSync(path.join(ansibleDir, 'group_vars', 'all.yml'), 'app_dir: /home/deploy/citations-needed\n')
  writeFileSync(path.join(ansibleDir, 'ansible.cfg'), '[defaults]\n')
  const log = path.join(dir, 'argv.log')
  const envLog = path.join(dir, 'ansible-config.log')
  const fake = path.join(bin, 'ansible-playbook')
  writeFileSync(
    fake,
    '#!/bin/sh\nfor a in "$@"; do printf \'%s\\n\' "$a" >> "$FAKE_LOG"; done\nprintf -- \'---\\n\' >> "$FAKE_LOG"\nprintf \'%s\\n\' "$ANSIBLE_CONFIG" > "$FAKE_ENV_LOG"\nexit "${FAKE_EXIT:-0}"\n',
  )
  chmodSync(fake, 0o755)
  const base = {
    ...process.env,
    PATH: `${bin}${path.delimiter}${process.env.PATH}`,
    FAKE_LOG: log,
    FAKE_ENV_LOG: envLog,
    DEPLOY_PLAYBOOK: path.join(ansibleDir, 'deploy.yml'),
  }
  delete base.SSH_ORIGINAL_COMMAND
  delete base.ANSIBLE_CONFIG
  const result = spawnSync(script, args, { encoding: 'utf8', env: { ...base, ...env } })
  const calls = existsSync(log)
    ? readFileSync(log, 'utf8').split('---\n').filter(Boolean).map((call) => call.split('\n').filter(Boolean))
    : []
  const ansibleConfig = existsSync(envLog) ? readFileSync(envLog, 'utf8').trim() : null
  rmSync(dir, { recursive: true, force: true })
  return { status: result.status, stderr: result.stderr, calls, ansibleConfig, ansibleDir }
}

// The argv the wrapper must pass to ansible-playbook for a ref, given the fixture's ansible dir.
const expectedArgv = (ansibleDir, ref) => [
  '-i',
  'localhost,',
  '-c',
  'local',
  '-e',
  `@${ansibleDir}/group_vars/all.yml`,
  '-e',
  `app_ref=${ref}`,
  path.join(ansibleDir, 'deploy.yml'),
]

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

test('a 40-hex commit SHA runs ansible-playbook against this host with a host list, the group vars file and app_ref', () => {
  const r = run([SHA])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(r.calls, [expectedArgv(r.ansibleDir, SHA)])
})

test('the wrapper exports ANSIBLE_CONFIG as the playbook directory ansible.cfg', () => {
  const r = run([SHA])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.ansibleConfig, path.join(r.ansibleDir, 'ansible.cfg'))
})

test('a tag named production is accepted and passed as app_ref', () => {
  const r = run(['production'])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(r.calls, [expectedArgv(r.ansibleDir, 'production')])
})

test('SSH_ORIGINAL_COMMAND supplies the ref when no argument is given', () => {
  const r = run([], { SSH_ORIGINAL_COMMAND: 'production' })
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(r.calls, [expectedArgv(r.ansibleDir, 'production')])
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

test('an uppercase 40-hex string is refused with exit 2, and nothing runs', () => {
  const r = run([SHA.toUpperCase()])
  assert.equal(r.status, 2)
  assert.deepEqual(r.calls, [])
})

test('a trailing newline in SSH_ORIGINAL_COMMAND is refused with exit 2, and nothing runs', () => {
  const r = run([], { SSH_ORIGINAL_COMMAND: 'v1\n' })
  assert.equal(r.status, 2)
  assert.deepEqual(r.calls, [])
})

test('a trailing space in the argument is refused with exit 2, and nothing runs', () => {
  const r = run(['v1 '])
  assert.equal(r.status, 2)
  assert.deepEqual(r.calls, [])
})

test('the token count does not change with the environment IFS', () => {
  const r = run([], { SSH_ORIGINAL_COMMAND: 'production', IFS: 'x' })
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(r.calls, [expectedArgv(r.ansibleDir, 'production')])
})

test('an 18-character hex string is read as a tag name and accepted', () => {
  const tag = '0123456789abcdef01'
  const r = run([tag])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(r.calls, [expectedArgv(r.ansibleDir, tag)])
})

test('a 39-character hex string is read as a tag name and accepted', () => {
  const tag = 'abcdef0123456789abcdef0123456789abcdef0'
  assert.equal(tag.length, 39)
  const r = run([tag])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(r.calls, [expectedArgv(r.ansibleDir, tag)])
})

test('a 41-character hex string is read as a tag name and accepted', () => {
  const tag = `${SHA}a`
  assert.equal(tag.length, 41)
  const r = run([tag])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(r.calls, [expectedArgv(r.ansibleDir, tag)])
})

test('a 101-character tag is refused with exit 2, and nothing runs', () => {
  const r = run([`v${'1'.repeat(100)}`])
  assert.equal(r.status, 2)
  assert.deepEqual(r.calls, [])
})

test('a tag starting with a dot is refused inside SSH_ORIGINAL_COMMAND, and nothing runs', () => {
  const r = run([], { SSH_ORIGINAL_COMMAND: '.prod' })
  assert.equal(r.status, 2)
  assert.deepEqual(r.calls, [])
})

test('a missing ansible-playbook exits non-zero with one clear message', () => {
  const r = run([SHA], { PATH: '/nonexistent-bin:/usr/bin:/bin' })
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /ansible-playbook is not on PATH/)
  assert.ok(r.stderr.trim().split('\n').length <= 2, `too much stderr:\n${r.stderr}`)
})
