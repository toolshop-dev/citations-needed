import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const script = path.join(root, 'scripts/portless-alias.sh')

// Scratch bin directory with a fake docker and a fake portless, both first on PATH.
// docker answers `compose ... port app 3000` with 127.0.0.1:PORT, where PORT is read from portFile on each call,
// and exits 1 while portFile does not exist (no published port). Every docker call is appended to DOCKER_LOG.
// portless appends its arguments to CALLS_LOG, one call per line, and exits 0.
function fakeTools(dir) {
  const bin = path.join(dir, 'bin')
  mkdirSync(bin)
  const portFile = path.join(dir, 'port')
  const callsLog = path.join(dir, 'calls.log')
  const dockerLog = path.join(dir, 'docker.log')
  const docker = `printf 'docker %s\\n' "$*" >> "$DOCKER_LOG"\nif [ -f '${portFile}' ]; then printf '127.0.0.1:%s\\n' "$(cat '${portFile}')"; exit 0; fi\nexit 1\n`
  const portless = `printf 'portless %s\\n' "$*" >> "$CALLS_LOG"\nexit 0\n`
  for (const [name, body] of [['docker', docker], ['portless', portless]]) {
    const file = path.join(bin, name)
    writeFileSync(file, `#!/bin/sh\n${body}`)
    chmodSync(file, 0o755)
  }
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, CALLS_LOG: callsLog, DOCKER_LOG: dockerLog }
  // PORTLESS_NAME is removed so a value in the developer's shell cannot change the name a test passes.
  delete env.PORTLESS_NAME
  return { env, portFile, callsLog, dockerLog }
}

const readLog = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '')

// Resolves once predicate() is true, and rejects after timeoutMs.
async function waitFor(predicate, what, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

// Starts portless-alias.sh --watch and resolves with the child and a promise for its exit (code and signal).
function startWatch(env, name = 'app.citations-needed') {
  const child = spawn('sh', [script, '--watch', name], { cwd: root, env: { ...env, PORTLESS_WATCH_INTERVAL: '0.1' }, stdio: 'ignore' })
  const exited = new Promise((resolve) => child.once('exit', (code, signal) => resolve({ code, signal })))
  return { child, exited }
}

test('--watch re-aliases the name when the published port changes', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'portless-alias-'))
  try {
    const t = fakeTools(dir)
    writeFileSync(t.portFile, '4001\n')
    const { child, exited } = startWatch(t.env)
    try {
      await waitFor(() => readLog(t.callsLog).includes('alias app.citations-needed 4001'), 'the first alias')
      writeFileSync(t.portFile, '4002\n')
      await waitFor(() => readLog(t.callsLog).includes('alias app.citations-needed 4002'), 'the second alias')
    } finally {
      child.kill('SIGTERM')
    }
    const { code } = await exited
    assert.equal(code, 0)
    const aliases = readLog(t.callsLog).split('\n').filter((line) => line.startsWith('portless alias'))
    assert.deepEqual(aliases, ['portless alias app.citations-needed 4001', 'portless alias app.citations-needed 4002'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('--watch aliases nothing while the app has no published port, keeps polling, and exits 0 on SIGTERM', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'portless-alias-'))
  try {
    const t = fakeTools(dir)
    const { child, exited } = startWatch(t.env)
    // Wait for several docker polls, so the loop has run with no port and is still going.
    await waitFor(() => readLog(t.dockerLog).split('\n').filter(Boolean).length >= 3, 'three polls')
    assert.equal(readLog(t.callsLog), '', 'portless must not run while the app has no port')
    child.kill('SIGTERM')
    const { code, signal } = await exited
    assert.equal(signal, null)
    assert.equal(code, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('one-shot mode with a name aliases once and exits 0 (the manual workaround)', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'portless-alias-'))
  try {
    const t = fakeTools(dir)
    writeFileSync(t.portFile, '4003\n')
    const result = spawnSync('sh', [script, 'app.citations-needed'], { cwd: root, env: t.env, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
    assert.equal(result.stdout, 'app.citations-needed.localhost -> 127.0.0.1:4003\n')
    assert.equal(readLog(t.callsLog), 'portless alias app.citations-needed 4003\n')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
