import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const script = path.join(root, 'scripts/ci-deploy.sh')
const SHA = 'abcdef0123456789abcdef0123456789abcdef01'
const HOST = '203.0.113.77'
const DIGEST = 'sha256:' + '0123456789abcdef'.repeat(4)

// A fake ssh on PATH. It writes its arguments, one per line, to a log, and exits with FAKE_SSH_EXIT (default 0).
// host: null leaves DEPLOY_HOST unset. (A default value would replace undefined, so null is the marker.)
function run(args, { env = {}, host = HOST, sshExit = '0' } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'ci-deploy-'))
  try {
    const bin = path.join(dir, 'bin')
    mkdirSync(bin)
    const log = path.join(dir, 'ssh.log')
    writeFileSync(path.join(bin, 'ssh'), `#!/bin/sh\nprintf '%s\\n' "$@" > "${log}"\nexit \${FAKE_SSH_EXIT:-0}\n`)
    chmodSync(path.join(bin, 'ssh'), 0o755)
    const childEnv = { ...process.env, PATH: `${bin}:${process.env.PATH}`, FAKE_SSH_EXIT: sshExit }
    delete childEnv.DEPLOY_HOST
    if (host !== null) childEnv.DEPLOY_HOST = host
    Object.assign(childEnv, env)
    const result = spawnSync('sh', [script, ...args], { encoding: 'utf8', env: childEnv })
    const ssh = existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter((line) => line !== '') : null
    return { status: result.status, stdout: result.stdout, stderr: result.stderr, ssh }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('ci-deploy.sh exists and is executable', () => {
  assert.ok(existsSync(script), 'scripts/ci-deploy.sh must exist')
  assert.notEqual(statSync(script).mode & 0o111, 0, 'it must be executable')
})

test('no argument: exit 2 and ssh is not called', () => {
  const r = run([])
  assert.equal(r.status, 2)
  assert.equal(r.ssh, null)
})

test('one argument (no digest): exit 2 and ssh is not called', () => {
  const r = run([SHA])
  assert.equal(r.status, 2)
  assert.equal(r.ssh, null)
})

test('a digest that is not sha256 plus 64 lowercase hex is refused with exit 2, and ssh is not called', () => {
  for (const bad of ['sha256:ABC', 'md5:' + '0'.repeat(32), 'sha256:' + 'g'.repeat(64), 'sha256:' + '0'.repeat(63), SHA]) {
    const r = run([SHA, bad])
    assert.equal(r.status, 2, bad)
    assert.equal(r.ssh, null, bad)
  }
})

for (const [label, ref] of [
  ['an uppercase 40-hex SHA', SHA.toUpperCase()],
  ['a 39-character hex string', SHA.slice(1)],
  ['a 41-character hex string', `${SHA}a`],
  ['a tag name', 'production'],
  ['a branch name', 'main'],
  ['an empty string', ''],
  ['a SHA with a trailing newline', `${SHA}\n`],
  ['a SHA with a leading space', ` ${SHA}`],
  ['a SHA followed by a second word', `${SHA} --help`],
  ['a leading dash', `-${SHA.slice(1)}`],
]) {
  test(`${label} is refused with exit 2, and ssh is not called`, () => {
    const r = run([ref, DIGEST])
    assert.equal(r.status, 2, r.stderr)
    assert.equal(r.ssh, null)
    assert.match(r.stderr, /refusing/)
  })
}

test('a missing DEPLOY_HOST is refused with exit 2, and ssh is not called', () => {
  const r = run([SHA, DIGEST], { host: null })
  assert.equal(r.status, 2)
  assert.equal(r.ssh, null)
})

for (const host of ['', '-oProxyCommand=id', '203.0.113.7 extra', 'host\tname', 'user@203.0.113.7', 'a@b@c']) {
  test(`DEPLOY_HOST ${JSON.stringify(host)} is refused with exit 2, and ssh is not called`, () => {
    const r = run([SHA, DIGEST], { host })
    assert.equal(r.status, 2)
    assert.equal(r.ssh, null)
  })
}

test('a valid SHA runs ssh with BatchMode, strict host keys, the deploy user, and the SHA as one argument', () => {
  const r = run([SHA, DIGEST])
  assert.equal(r.status, 0, r.stderr)
  assert.ok(r.ssh, 'ssh must be called')
  const args = r.ssh
  assert.ok(args.includes('BatchMode=yes'), 'BatchMode=yes')
  assert.ok(args.includes('StrictHostKeyChecking=yes'), 'StrictHostKeyChecking=yes')
  assert.ok(args.includes('-T'), 'no pty')
  assert.ok(args.includes(`deploy@${HOST}`), 'target is deploy@<DEPLOY_HOST>')
  assert.equal(args[args.length - 1], `${SHA} ${DIGEST}`, 'the SHA and digest are the last remote command, one argument')
  assert.equal(args.filter((a) => a === `${SHA} ${DIGEST}`).length, 1)
  assert.ok(!args.includes('-i'), 'no key path is passed: the workflow loads the key into ssh-agent')
})

test("ssh's exit status is the script's exit status", () => {
  const r = run([SHA, DIGEST], { sshExit: '7' })
  assert.equal(r.status, 7)
})

test('the host is never printed, on success or on refusal', () => {
  const ok = run([SHA, DIGEST])
  assert.ok(!ok.stdout.includes(HOST) && !ok.stderr.includes(HOST))
  const bad = run(['nope', DIGEST])
  assert.ok(!bad.stdout.includes(HOST) && !bad.stderr.includes(HOST))
})
