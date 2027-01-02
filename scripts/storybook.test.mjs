import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const script = path.join(root, 'scripts/storybook.sh')

// Listens on 127.0.0.1 at port (0 picks a free one). Resolves with the bound port and a close function.
function listen(port) {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      resolve({ port: server.address().port, close: () => new Promise((done) => server.close(done)) })
    })
  })
}

// Holds listeners on `count` consecutive 127.0.0.1 ports, so the script must skip past them.
async function holdConsecutive(count) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const probe = await listen(0)
    const first = probe.port
    await probe.close()
    if (first > 65000) continue
    const held = []
    try {
      for (let i = 0; i < count; i++) held.push(await listen(first + i))
      return { first, close: () => Promise.all(held.map((h) => h.close())) }
    } catch {
      await Promise.all(held.map((h) => h.close()))
    }
  }
  throw new Error('could not hold consecutive ports')
}

// A port that was free a moment ago. The script's own probe is the real check.
async function freePort() {
  const l = await listen(0)
  const port = l.port
  await l.close()
  return port
}

// Stands in for a Storybook server: listens on 127.0.0.1:port after delayMs, and stays up until it is killed.
// Writes 'listening' to CALLS_LOG when that happens (if CALLS_LOG is set) and to stdout either way.
const LISTEN_JS = `const [port, delay] = process.argv.slice(2)
const fs = require('node:fs')
const { createServer } = require('node:net')
setTimeout(() => {
  createServer().listen(Number(port), '127.0.0.1', () => {
    if (process.env.CALLS_LOG) fs.appendFileSync(process.env.CALLS_LOG, 'listening\\n')
    process.stdout.write('listening\\n')
  })
}, Number(delay))
`

// Fake portless and npm, first on PATH. Each records its arguments in CALLS_LOG, one call per line.
// npmBody is shell run after that record, in place of Storybook. The fake npm writes its pid to npm.pid in dir.
// portlessStatus is the exit status of the fake portless.
function fakeTools(dir, { npmBody = '', portlessStatus = 0 } = {}) {
  const bin = path.join(dir, 'bin')
  mkdirSync(bin)
  const listenJs = path.join(dir, 'listen.cjs')
  writeFileSync(listenJs, LISTEN_JS)
  const pidFile = path.join(dir, 'npm.pid')
  const bodies = {
    portless: `printf 'portless %s\\n' "$*" >> "$CALLS_LOG"\nexit ${portlessStatus}\n`,
    npm: `printf 'npm %s\\n' "$*" >> "$CALLS_LOG"\necho $$ > '${pidFile}'\n${npmBody}\n`,
  }
  for (const name of ['portless', 'npm']) {
    const file = path.join(bin, name)
    writeFileSync(file, `#!/bin/sh\n${bodies[name]}`)
    chmodSync(file, 0o755)
  }
  return { bin, log: path.join(dir, 'calls.log'), listenJs, pidFile }
}

// The npm body that stands in for Storybook listening on port after delayMs.
const listenBody = (tools, port, delayMs = 0) => `node '${tools.listenJs}' ${port} ${delayMs}`

// Starts storybook.sh and resolves its result when it exits. The child handle lets a test send signals to the script.
function startScript(args, { bin, log, env = {} }) {
  const childEnv = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, CALLS_LOG: log }
  delete childEnv.STORYBOOK_START_PORT
  delete childEnv.STORYBOOK_READY_TIMEOUT
  Object.assign(childEnv, env)
  const child = spawn(script, args, { cwd: root, env: childEnv })
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (chunk) => (stdout += chunk))
  child.stderr.on('data', (chunk) => (stderr += chunk))
  const done = new Promise((resolve, reject) => {
    child.on('error', reject)
    // 'exit', not 'close': a leftover grandchild that holds the stdout pipe must not hang the test.
    child.on('exit', (status) => resolve({ status, stdout, stderr }))
  })
  return { child, done }
}

function runScript(args, tools) {
  return startScript(args, tools).done
}

const callsOf = (log) => (existsSync(log) ? readFileSync(log, 'utf8') : '')

// Polls cond (sync or async) every 50 ms until it is true, or fails after ms.
async function waitFor(cond, ms, what) {
  const until = Date.now() + ms
  while (!(await cond())) {
    if (Date.now() > until) throw new Error(`timed out waiting for ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

// Runs the script until portless and npm have both been called, then sends TERM to the script, as Tilt does, and returns its result.
async function runUntilAliased(args, tools) {
  const run = startScript(args, tools)
  await waitFor(() => /^portless /m.test(callsOf(tools.log)) && /^npm /m.test(callsOf(tools.log)), 15000, 'the portless and npm calls').catch(() => {})
  run.child.kill('SIGTERM')
  return run.done
}

// True when nothing listens on the port now. Used only to choose which test runs, never as an assertion.
async function isFree(port) {
  try {
    const l = await listen(port)
    await l.close()
    return true
  } catch {
    return false
  }
}

function isAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

test('storybook.sh is an executable POSIX shell script with set -eu', () => {
  const text = readFileSync(script, 'utf8')
  assert.match(text, /^#!\/bin\/sh$/m)
  assert.match(text, /^set -eu$/m)
  assert.notEqual(statSync(script).mode & 0o111, 0, "storybook.sh must be executable")
})

test('with a name, storybook.sh registers that name as the alias at the first free port past a busy one', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'storybook-test-'))
  const busy = await holdConsecutive(2)
  try {
    const port = busy.first + 2
    const tools = fakeTools(dir, { npmBody: listenBody({ listenJs: path.join(dir, 'listen.cjs') }, port) })
    await runUntilAliased(['storybook.citations-needed'], { ...tools, env: { STORYBOOK_START_PORT: String(busy.first) } })
    assert.match(callsOf(tools.log), new RegExp(`^portless alias storybook\\.citations-needed ${port}$`, 'm'))
  } finally {
    await busy.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('with a worker name, storybook.sh registers k3fq0xa9.storybook.citations-needed at the port it runs on', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'storybook-test-'))
  const port = await freePort()
  try {
    const tools = fakeTools(dir, { npmBody: listenBody({ listenJs: path.join(dir, 'listen.cjs') }, port, 1000) })
    await runUntilAliased(['k3fq0xa9.storybook.citations-needed'], { ...tools, env: { STORYBOOK_START_PORT: String(port) } })
    const calls = callsOf(tools.log)
    assert.match(calls, new RegExp(`^portless alias k3fq0xa9\\.storybook\\.citations-needed ${port}$`, 'm'))
    assert.doesNotMatch(calls, /storybook\.k3fq0xa9/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('without STORYBOOK_START_PORT, storybook.sh starts at 6006 when 6006 is free', { skip: (await isFree(6006)) ? false : 'port 6006 is in use on this machine' }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'storybook-test-'))
  try {
    const tools = fakeTools(dir, { npmBody: listenBody({ listenJs: path.join(dir, 'listen.cjs') }, 6006) })
    await runUntilAliased(['k3fq0xa9.storybook.citations-needed'], tools)
    assert.match(callsOf(tools.log), /^portless alias k3fq0xa9\.storybook\.citations-needed 6006$/m)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('storybook.sh runs Storybook with -p <port> --exact-port on the port it registered', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'storybook-test-'))
  const busy = await holdConsecutive(1)
  try {
    const port = busy.first + 1
    const tools = fakeTools(dir, { npmBody: listenBody({ listenJs: path.join(dir, 'listen.cjs') }, port) })
    await runUntilAliased(['storybook.citations-needed'], { ...tools, env: { STORYBOOK_START_PORT: String(busy.first) } })
    const calls = callsOf(tools.log)
    assert.match(calls, new RegExp(`^portless alias storybook\\.citations-needed ${port}$`, 'm'))
    assert.match(calls, new RegExp(`^npm --prefix web run storybook -- -p ${port} --exact-port$`, 'm'))
  } finally {
    await busy.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('with no name, storybook.sh skips the alias and still runs Storybook on the free port', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'storybook-test-'))
  const busy = await holdConsecutive(1)
  try {
    const tools = fakeTools(dir)
    const result = await runScript([], { ...tools, env: { STORYBOOK_START_PORT: String(busy.first) } })
    assert.equal(result.status, 0, result.stderr)
    const calls = callsOf(tools.log)
    assert.doesNotMatch(calls, /^portless /m)
    assert.match(calls, new RegExp(`^npm --prefix web run storybook -- -p ${busy.first + 1} --exact-port$`, 'm'))
  } finally {
    await busy.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('with no nc on PATH, storybook.sh exits 1 before any alias or npm call', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'storybook-test-'))
  try {
    const tools = fakeTools(dir)
    // A PATH with the fake portless and npm and only the utilities the script needs (sh, dirname), and no nc.
    const minimal = path.join(dir, 'minimal')
    mkdirSync(minimal)
    for (const name of ['sh', 'dirname']) {
      const found = spawnSync('/bin/sh', ['-c', `command -v ${name}`], { encoding: 'utf8' }).stdout.trim()
      symlinkSync(found, path.join(minimal, name))
    }
    const result = await runScript(['storybook.citations-needed'], { ...tools, env: { PATH: `${tools.bin}${path.delimiter}${minimal}` } })
    assert.equal(result.status, 1, result.stderr)
    assert.match(result.stderr, /nc/)
    assert.equal(callsOf(tools.log), '', 'portless and npm must not be called')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the alias is registered only after the Storybook child is listening on the port', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'storybook-test-'))
  const port = await freePort()
  try {
    const tools = fakeTools(dir, { npmBody: listenBody({ listenJs: path.join(dir, 'listen.cjs') }, port, 1000) })
    await runUntilAliased(['storybook.citations-needed'], { ...tools, env: { STORYBOOK_START_PORT: String(port) } })
    const lines = callsOf(tools.log).split('\n')
    const listening = lines.indexOf('listening')
    const alias = lines.findIndex((line) => line.startsWith('portless alias storybook.citations-needed'))
    assert.notEqual(listening, -1, 'the fake Storybook must have started listening')
    assert.notEqual(alias, -1, 'the alias must have been registered')
    assert.ok(listening < alias, `alias at line ${alias} came before listening at line ${listening}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a port taken by another process at pick time is not aliased, and the script exits non-zero', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'storybook-test-'))
  const port = await freePort()
  try {
    // Storybook cannot bind: it fails with EADDRINUSE after a moment, without listening.
    const tools = fakeTools(dir, { npmBody: 'sleep 1\necho "EADDRINUSE" >&2\nexit 1' })
    // Another process takes the port just after the script's probe, as a second checkout's Storybook would.
    const other = spawn(process.execPath, [tools.listenJs, String(port), '0'], { stdio: ['ignore', 'pipe', 'ignore'] })
    try {
      await new Promise((resolve) => other.stdout.once('data', resolve))
      const result = await runScript(['storybook.citations-needed'], { ...tools, env: { STORYBOOK_START_PORT: String(port) } })
      assert.notEqual(result.status, 0, 'the script must exit non-zero')
      assert.doesNotMatch(callsOf(tools.log), /^portless /m, 'no alias may be registered')
    } finally {
      other.kill('SIGTERM')
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("another checkout's listener on the port while this Storybook is starting does not count as ready", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'storybook-test-'))
  const port = await freePort()
  try {
    // The child sleeps, then exits without listening. Meanwhile a listener from this test process holds the port.
    const tools = fakeTools(dir, { npmBody: 'sleep 2' })
    const run = startScript(['storybook.citations-needed'], { ...tools, env: { STORYBOOK_START_PORT: String(port) } })
    await new Promise((resolve) => setTimeout(resolve, 300))
    const other = await listen(port)
    try {
      const result = await run.done
      assert.notEqual(result.status, 0, 'the script must exit non-zero')
      assert.doesNotMatch(callsOf(tools.log), /^portless /m, 'no alias may be registered')
    } finally {
      await other.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('if Storybook does not listen within STORYBOOK_READY_TIMEOUT, the script stops it and exits non-zero', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'storybook-test-'))
  const port = await freePort()
  try {
    const tools = fakeTools(dir, { npmBody: 'sleep 5' })
    const result = await runScript(['storybook.citations-needed'], { ...tools, env: { STORYBOOK_START_PORT: String(port), STORYBOOK_READY_TIMEOUT: '2' } })
    assert.notEqual(result.status, 0, 'the script must exit non-zero')
    assert.doesNotMatch(callsOf(tools.log), /^portless /m, 'no alias may be registered')
    const pid = Number(readFileSync(tools.pidFile, 'utf8'))
    assert.equal(isAlive(pid), false, 'the Storybook child must be stopped')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('if the alias call fails, the script stops Storybook and exits non-zero', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'storybook-test-'))
  const port = await freePort()
  try {
    const tools = fakeTools(dir, { npmBody: listenBody({ listenJs: path.join(dir, 'listen.cjs') }, port), portlessStatus: 1 })
    const result = await runScript(['storybook.citations-needed'], { ...tools, env: { STORYBOOK_START_PORT: String(port) } })
    assert.notEqual(result.status, 0, 'the script must exit non-zero')
    const pid = Number(readFileSync(tools.pidFile, 'utf8'))
    assert.equal(isAlive(pid), false, 'the Storybook child must not be left running')
    await waitFor(() => isFree(port), 3000, 'the listener to go away')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
