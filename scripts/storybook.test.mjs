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

// A fake portless and npm, first on PATH. Each records its arguments in CALLS_LOG, one call per line.
function fakeTools(dir) {
  const bin = path.join(dir, 'bin')
  mkdirSync(bin)
  for (const name of ['portless', 'npm']) {
    const file = path.join(bin, name)
    writeFileSync(file, `#!/bin/sh\nprintf '${name} %s\\n' "$*" >> "$CALLS_LOG"\n`)
    chmodSync(file, 0o755)
  }
  return { bin, log: path.join(dir, 'calls.log') }
}

function runScript(args, { bin, log, env = {} }) {
  const childEnv = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, CALLS_LOG: log }
  delete childEnv.STORYBOOK_START_PORT
  Object.assign(childEnv, env)
  return new Promise((resolve, reject) => {
    const child = spawn(script, args, { cwd: root, env: childEnv })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => (stdout += chunk))
    child.stderr.on('data', (chunk) => (stderr += chunk))
    child.on('error', reject)
    child.on('close', (status) => resolve({ status, stdout, stderr }))
  })
}

const callsOf = (log) => (existsSync(log) ? readFileSync(log, 'utf8') : '')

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

test('storybook.sh is an executable POSIX shell script with set -eu', () => {
  const text = readFileSync(script, 'utf8')
  assert.match(text, /^#!\/bin\/sh$/m)
  assert.match(text, /^set -eu$/m)
  assert.notEqual(statSync(script).mode & 0o111, 0, "storybook.sh must be executable")
})

test('with a name, storybook.sh registers storybook.<name> at the first free port past a busy one', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'storybook-test-'))
  const busy = await holdConsecutive(2)
  try {
    const tools = fakeTools(dir)
    const result = await runScript(['citations-needed'], { ...tools, env: { STORYBOOK_START_PORT: String(busy.first) } })
    assert.equal(result.status, 0, result.stderr)
    const port = busy.first + 2
    assert.match(callsOf(tools.log), new RegExp(`^portless alias storybook\\.citations-needed ${port}$`, 'm'))
  } finally {
    await busy.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('without STORYBOOK_START_PORT, storybook.sh starts at 6006 when 6006 is free', { skip: (await isFree(6006)) ? false : 'port 6006 is in use on this machine' }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'storybook-test-'))
  try {
    const tools = fakeTools(dir)
    const result = await runScript(['wP.citations-needed'], tools)
    assert.equal(result.status, 0, result.stderr)
    assert.match(callsOf(tools.log), /^portless alias storybook\.wP\.citations-needed 6006$/m)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('storybook.sh runs Storybook with -p <port> --exact-port on the port it registered', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'storybook-test-'))
  const busy = await holdConsecutive(1)
  try {
    const tools = fakeTools(dir)
    const result = await runScript(['citations-needed'], { ...tools, env: { STORYBOOK_START_PORT: String(busy.first) } })
    assert.equal(result.status, 0, result.stderr)
    const port = busy.first + 1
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
    const result = await runScript(['citations-needed'], { ...tools, env: { PATH: `${tools.bin}${path.delimiter}${minimal}` } })
    assert.equal(result.status, 1, result.stderr)
    assert.match(result.stderr, /nc/)
    assert.equal(callsOf(tools.log), '', 'portless and npm must not be called')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
