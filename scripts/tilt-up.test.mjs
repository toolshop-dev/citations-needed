import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const script = path.join(root, 'scripts/tilt-up.sh')
const readme = path.join(root, 'README.md')
// The fake nc runs this real one after logging the probe.
const realNc = spawnSync('/bin/sh', ['-c', 'command -v nc'], { encoding: 'utf8' }).stdout.trim()

const scratchDirs = []
after(() => {
  for (const dir of scratchDirs) rmSync(dir, { recursive: true, force: true })
})

// A new scratch directory under os.tmpdir(), removed when the test file finishes.
function scratch() {
  const dir = mkdtempSync(path.join(tmpdir(), 'tilt-up-test-'))
  scratchDirs.push(dir)
  return dir
}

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

// A pid that belongs to a process that has already exited.
async function deadPid() {
  const child = spawn(process.execPath, ['-e', ''])
  await new Promise((resolve) => child.on('exit', resolve))
  return child.pid
}

function isAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

// A bin directory with a fake tilt and an nc wrapper, and a lock directory for the script.
// The fake tilt traps TERM, INT and HUP, and on each one appends "signal <NAME>" to CALLS_LOG and exits. It then appends
// its arguments to CALLS_LOG, echoes TILT-STARTED to stdout, sleeps FAKE_TILT_HOLD seconds (default 0), and exits with
// FAKE_TILT_STATUS (default 0). The fake nc appends each probe to CALLS_LOG, then runs the real nc, so a test can see
// when the script probes.
function fakeTools() {
  const dir = scratch()
  const bin = path.join(dir, 'bin')
  mkdirSync(bin)
  const bodies = {
    tilt: `trap 'printf "signal TERM\\n" >> "$CALLS_LOG"; exit 143' TERM
trap 'printf "signal INT\\n" >> "$CALLS_LOG"; exit 130' INT
trap 'printf "signal HUP\\n" >> "$CALLS_LOG"; exit 129' HUP
printf 'tilt %s\\n' "$*" >> "$CALLS_LOG"
echo TILT-STARTED
sleep "\${FAKE_TILT_HOLD:-0}"
exit "\${FAKE_TILT_STATUS:-0}"
`,
    nc: `printf 'nc %s\\n' "$*" >> "$CALLS_LOG"\nexec '${realNc}' "$@"\n`,
  }
  for (const [name, body] of Object.entries(bodies)) {
    const file = path.join(bin, name)
    writeFileSync(file, `#!/bin/sh\n${body}`)
    chmodSync(file, 0o755)
  }
  return { bin, log: path.join(dir, 'calls.log'), lockDir: path.join(dir, 'locks'), dir }
}

// Starts tilt-up.sh with args and resolves its result when it exits. The child handle lets a test send signals.
// env is layered over the test environment, so it can override PATH or any TILT_ variable.
function startScript({ tools, log = tools.log, args = [], env = {} }) {
  const childEnv = { ...process.env, PATH: `${tools.bin}${path.delimiter}${process.env.PATH}`, CALLS_LOG: log, TILT_PORT_LOCK_DIR: tools.lockDir }
  for (const key of ['TILT_PORT', 'TILT_START_PORT', 'FAKE_TILT_HOLD', 'FAKE_TILT_STATUS']) delete childEnv[key]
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

const runScript = (options) => startScript(options).done

const callsOf = (log) => (existsSync(log) ? readFileSync(log, 'utf8') : '')

// Polls cond every 50 ms until it is true, or fails after ms.
async function waitFor(cond, ms, what) {
  const until = Date.now() + ms
  while (!(await cond())) {
    if (Date.now() > until) throw new Error(`timed out waiting for ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

// A PATH directory holding only sh and dirname, plus the named fake commands. Used to hide nc or tilt.
function minimalBin(tools, names) {
  const dir = path.join(tools.dir, 'minimal')
  mkdirSync(dir)
  for (const name of ['sh', 'dirname']) {
    symlinkSync(spawnSync('/bin/sh', ['-c', `command -v ${name}`], { encoding: 'utf8' }).stdout.trim(), path.join(dir, name))
  }
  for (const name of names) symlinkSync(path.join(tools.bin, name), path.join(dir, name))
  return dir
}

test('tilt-up.sh is an executable POSIX shell script with set -eu', () => {
  const text = readFileSync(script, 'utf8')
  assert.match(text, /^#!\/bin\/sh$/m)
  assert.match(text, /^set -eu$/m)
  assert.notEqual(statSync(script).mode & 0o111, 0, 'tilt-up.sh must be executable')
})

test('with no start port set, tilt-up.sh starts tilt up on the first free port from 10350', async () => {
  // 10350 is the default, but another Tilt may hold it on this machine, so the expected port is the first free one from there.
  let expected = 10350
  while (!(await isFree(expected))) expected++
  const tools = fakeTools()
  const result = await runScript({ tools })
  assert.equal(result.status, 0, result.stderr)
  assert.match(callsOf(tools.log), new RegExp(`^tilt up --port ${expected}$`, 'm'))
})

test('with a listener on the first port, tilt-up.sh starts tilt up on the next one', async () => {
  const busy = await holdConsecutive(1)
  const tools = fakeTools()
  try {
    const result = await runScript({ tools, env: { TILT_START_PORT: String(busy.first) } })
    assert.equal(result.status, 0, result.stderr)
    assert.match(callsOf(tools.log), new RegExp(`^tilt up --port ${busy.first + 1}$`, 'm'))
  } finally {
    await busy.close()
  }
})

test('two runs started at the same moment from one lock directory get two different ports', async () => {
  const tools = fakeTools()
  const start = await freePort()
  const logA = path.join(tools.dir, 'a.log')
  const logB = path.join(tools.dir, 'b.log')
  // Each fake tilt holds its port for 3 seconds, so both runs are still up when the second one probes.
  const env = { TILT_START_PORT: String(start), FAKE_TILT_HOLD: '3' }
  const a = startScript({ tools, log: logA, env })
  const b = startScript({ tools, log: logB, env })
  await waitFor(() => /^tilt up/m.test(callsOf(logA)) && /^tilt up/m.test(callsOf(logB)), 10000, 'both tilt up calls')
  const portOf = (log) => Number(/^tilt up --port (\d+)$/m.exec(callsOf(log))[1])
  assert.notEqual(portOf(logA), portOf(logB), 'both runs must not use the same port')
  const [resultA, resultB] = await Promise.all([a.done, b.done])
  assert.equal(resultA.status, 0, resultA.stderr)
  assert.equal(resultB.status, 0, resultB.stderr)
})

test('a free TILT_PORT is used as given, even when it is not the first free port', async () => {
  const busy = await holdConsecutive(2)
  const tools = fakeTools()
  const wanted = await freePort()
  try {
    const result = await runScript({ tools, env: { TILT_START_PORT: String(busy.first), TILT_PORT: String(wanted) } })
    assert.equal(result.status, 0, result.stderr)
    assert.match(callsOf(tools.log), new RegExp(`^tilt up --port ${wanted}$`, 'm'))
  } finally {
    await busy.close()
  }
})

test('a TILT_PORT with a listener on it is refused: non-zero exit, the port named, and tilt not started', async () => {
  const tools = fakeTools()
  const busy = await listen(0)
  try {
    const result = await runScript({ tools, env: { TILT_PORT: String(busy.port) } })
    assert.notEqual(result.status, 0, 'the script must exit non-zero')
    assert.match(result.stderr, new RegExp(String(busy.port)))
    assert.doesNotMatch(callsOf(tools.log), /^tilt /m, 'tilt must not be started')
  } finally {
    await busy.close()
  }
})

test('a TILT_PORT that is not a port number is refused before anything is probed or locked', async () => {
  for (const bad of ['abc', '0', '65536', '12x', '99999999999999', '-1']) {
    const tools = fakeTools()
    const result = await runScript({ tools, env: { TILT_PORT: bad } })
    assert.notEqual(result.status, 0, `TILT_PORT=${bad} must exit non-zero`)
    assert.match(result.stderr, new RegExp(bad.replace('-', '\\-')), `TILT_PORT=${bad}: the message must name the value`)
    assert.equal(callsOf(tools.log), '', `TILT_PORT=${bad}: no probe and no tilt call`)
    assert.equal(existsSync(tools.lockDir), false, `TILT_PORT=${bad}: no lock directory`)
  }
})

test('a port is free again once the tilt up that held it has exited', async () => {
  const tools = fakeTools()
  const start = await freePort()
  const env = { TILT_START_PORT: String(start) }
  const first = await runScript({ tools, env })
  const second = await runScript({ tools, env })
  assert.equal(first.status, 0, first.stderr)
  assert.equal(second.status, 0, second.stderr)
  assert.match(callsOf(tools.log), new RegExp(`^tilt up --port ${start}$`, 'gm'))
  assert.equal(callsOf(tools.log).match(new RegExp(`^tilt up --port ${start}$`, 'gm')).length, 2)
})

test('TERM to the script stops it only after tilt exits, and then the lock is released', async () => {
  const tools = fakeTools()
  const start = await freePort()
  const run = startScript({ tools, env: { TILT_START_PORT: String(start), FAKE_TILT_HOLD: '1' } })
  await waitFor(() => /^tilt up/m.test(callsOf(tools.log)), 10000, 'the tilt up call')
  run.child.kill('SIGTERM')
  await run.done
  assert.equal(existsSync(path.join(tools.lockDir, String(start))), false, 'the lock must be released')
  const again = await runScript({ tools, env: { TILT_START_PORT: String(start) } })
  assert.equal(again.status, 0, again.stderr)
  assert.match(callsOf(tools.log), new RegExp(`^tilt up --port ${start}$`, 'gm'))
})

test('a lock left by a dead process does not hold its port', async () => {
  const tools = fakeTools()
  const start = await freePort()
  mkdirSync(path.join(tools.lockDir, String(start)), { recursive: true })
  writeFileSync(path.join(tools.lockDir, String(start), 'pid'), `${await deadPid()}\n`)
  const result = await runScript({ tools, env: { TILT_START_PORT: String(start) } })
  assert.equal(result.status, 0, result.stderr)
  assert.match(callsOf(tools.log), new RegExp(`^tilt up --port ${start}$`, 'm'))
})

test('a lock held by a live process is not taken over', async () => {
  const tools = fakeTools()
  const start = await freePort()
  mkdirSync(path.join(tools.lockDir, String(start)), { recursive: true })
  writeFileSync(path.join(tools.lockDir, String(start), 'pid'), `${process.pid}\n`)
  const result = await runScript({ tools, env: { TILT_START_PORT: String(start) } })
  assert.equal(result.status, 0, result.stderr)
  assert.match(callsOf(tools.log), new RegExp(`^tilt up --port ${start + 1}$`, 'm'))
})

test('tilt-up.sh prints http://localhost:<port> before it starts tilt', async () => {
  const tools = fakeTools()
  const start = await freePort()
  const result = await runScript({ tools, env: { TILT_START_PORT: String(start) } })
  assert.equal(result.status, 0, result.stderr)
  const url = result.stdout.indexOf(`http://localhost:${start}`)
  const started = result.stdout.indexOf('TILT-STARTED')
  assert.notEqual(url, -1, `the URL must be printed, got: ${result.stdout}`)
  assert.notEqual(started, -1, 'the fake tilt must have started')
  assert.ok(url < started, 'the URL must come before tilt starts')
})

test('with no nc on PATH, tilt-up.sh exits 1 before any probe, lock or tilt call', async () => {
  const tools = fakeTools()
  const result = await runScript({ tools, env: { PATH: minimalBin(tools, ['tilt']) } })
  assert.equal(result.status, 1, result.stderr)
  assert.match(result.stderr, /\bnc\b/)
  assert.equal(callsOf(tools.log), '', 'no probe and no tilt call')
  assert.equal(existsSync(tools.lockDir), false, 'no lock directory')
})

test('with no tilt on PATH, tilt-up.sh exits 1 before any probe or lock', async () => {
  const tools = fakeTools()
  const result = await runScript({ tools, env: { PATH: minimalBin(tools, ['nc']) } })
  assert.equal(result.status, 1, result.stderr)
  assert.match(result.stderr, /\btilt\b/)
  assert.equal(callsOf(tools.log), '', 'no probe and no tilt call')
  assert.equal(existsSync(tools.lockDir), false, 'no lock directory')
})

test('README "Running with Tilt" names tilt-up.sh and TILT_PORT, says how to find the running port, and keeps the docs-test wording', () => {
  const text = readFileSync(readme, 'utf8')
  const start = text.indexOf('\n## Running with Tilt\n')
  assert.notEqual(start, -1, 'the Running with Tilt heading must exist')
  const next = text.indexOf('\n## ', start + 1)
  const section = text.slice(start, next === -1 ? undefined : next)
  assert.match(section, /scripts\/tilt-up\.sh/)
  assert.match(section, /TILT_PORT/)
  assert.match(section, /\bps\b/, 'the section must say how to find the port with ps')
  assert.match(section, /--port/)
  assert.match(section, /TILT_PORT=\S+ tilt /, 'the section must show a tilt CLI command run with TILT_PORT set')
  for (const pattern of [/tilt up/, /tilt down/, /docker compose down -v/, /migrate/]) assert.match(section, pattern)
})

test('README "Running with Tilt" does not say a bare tilt up always uses 10350', () => {
  const text = readFileSync(readme, 'utf8')
  const start = text.indexOf('\n## Running with Tilt\n')
  const next = text.indexOf('\n## ', start + 1)
  const section = text.slice(start, next === -1 ? undefined : next)
  assert.doesNotMatch(section, /bare `tilt up` always/)
  assert.doesNotMatch(section, /no `--port`[^\n]*10350/)
  assert.match(section, /TILT_PORT[^\n]*environment/, 'the section must say a Tilt without --port takes TILT_PORT from its environment')
})

test('--port in the arguments is refused, and the message says to pass a port with TILT_PORT, before any probe, lock or tilt call', async () => {
  for (const args of [['--port', '9999'], ['--port=9999']]) {
    const tools = fakeTools()
    const result = await runScript({ tools, args })
    assert.notEqual(result.status, 0, `${args.join(' ')}: the script must exit non-zero`)
    assert.match(result.stderr, /TILT_PORT/, `${args.join(' ')}: the message must name TILT_PORT`)
    assert.equal(callsOf(tools.log), '', `${args.join(' ')}: no probe and no tilt call`)
    assert.equal(existsSync(tools.lockDir), false, `${args.join(' ')}: no lock directory`)
  }
})

test('TERM, INT and HUP sent to the script reach tilt, and the lock is released once tilt has exited', async () => {
  for (const [signal, name] of [['SIGTERM', 'TERM'], ['SIGINT', 'INT'], ['SIGHUP', 'HUP']]) {
    const tools = fakeTools()
    const start = await freePort()
    const lock = path.join(tools.lockDir, String(start))
    const run = startScript({ tools, env: { TILT_START_PORT: String(start), FAKE_TILT_HOLD: '5' } })
    await waitFor(() => /^tilt up/m.test(callsOf(tools.log)), 10000, 'the tilt up call')
    run.child.kill(signal)
    await run.done
    assert.match(callsOf(tools.log), new RegExp(`^signal ${name}$`, 'm'), `tilt must receive ${name}`)
    assert.equal(existsSync(lock), false, `the lock must be released after ${name}`)
  }
})

test('two runs reclaiming one dead lock: the second waits for the first and takes another port', async () => {
  const tools = fakeTools()
  const start = await freePort()
  const lock = path.join(tools.lockDir, String(start))
  mkdirSync(lock, { recursive: true })
  writeFileSync(path.join(lock, 'pid'), `${await deadPid()}\n`)
  const logA = path.join(tools.dir, 'a.log')
  const logB = path.join(tools.dir, 'b.log')
  const env = { TILT_START_PORT: String(start), FAKE_TILT_HOLD: '3' }
  // The first run holds the reclaim lock and sleeps after reading the dead pid, so the second run starts inside that window.
  const a = startScript({ tools, log: logA, env: { ...env, TILT_UP_TEST_RECLAIM_PAUSE: '1' } })
  await waitFor(() => existsSync(path.join(tools.lockDir, '.reclaim')), 10000, 'the first run to take the reclaim lock')
  const b = startScript({ tools, log: logB, env })
  const [resultA, resultB] = await Promise.all([a.done, b.done])
  assert.equal(resultA.status, 0, resultA.stderr)
  assert.equal(resultB.status, 0, resultB.stderr)
  const portOf = (log) => Number(/^tilt up --port (\d+)$/m.exec(callsOf(log))[1])
  assert.equal(portOf(logA), start, 'the first run takes the reclaimed port')
  assert.notEqual(portOf(logB), start, 'the second run must not take the port the first run holds')
})

test('a stale reclaim lock is cleared only while it still names its dead pid: a late clearer does not delete a live lock', async () => {
  const tools = fakeTools()
  const start = await freePort()
  const lock = path.join(tools.lockDir, String(start))
  const dead = await deadPid()
  mkdirSync(lock, { recursive: true })
  writeFileSync(path.join(lock, 'pid'), `${dead}\n`)
  writeFileSync(path.join(tools.lockDir, '.reclaim'), `${dead}\n`)
  const logC = path.join(tools.dir, 'c.log')
  const logB = path.join(tools.dir, 'b.log')
  const env = { TILT_START_PORT: String(start) }
  // C reads the dead pid, then sleeps 1.5 s before it clears the reclaim lock.
  const c = startScript({ tools, log: logC, env: { ...env, TILT_UP_TEST_MUTEX_PAUSE: '1.5' } })
  await new Promise((resolve) => setTimeout(resolve, 500))
  // B reads the same dead pid, clears the reclaim lock, takes it, and holds it for 3 s while it waits on the stale port.
  const b = startScript({ tools, log: logB, env: { ...env, TILT_UP_TEST_RECLAIM_PAUSE: '3' } })
  const [resultC, resultB] = await Promise.all([c.done, b.done])
  assert.equal(resultC.status, 0, resultC.stderr)
  assert.equal(resultB.status, 0, resultB.stderr)
  const portOf = (log) => Number(/^tilt up --port (\d+)$/m.exec(callsOf(log))[1])
  assert.notEqual(portOf(logB), portOf(logC), 'the two runs must not both take the stale port')
})

test('a lock whose pid is empty, not a number, 0, or missing is stale: its port is reclaimed and used', async () => {
  for (const pidText of ['', 'abc\n', '0\n', null]) {
    const tools = fakeTools()
    const start = await freePort()
    const lock = path.join(tools.lockDir, String(start))
    mkdirSync(lock, { recursive: true })
    if (pidText !== null) writeFileSync(path.join(lock, 'pid'), pidText)
    const label = JSON.stringify(pidText)
    const result = await runScript({ tools, env: { TILT_START_PORT: String(start) } })
    assert.equal(result.status, 0, `pid ${label}: ${result.stderr}`)
    assert.match(callsOf(tools.log), new RegExp(`^tilt up --port ${start}$`, 'm'), `pid ${label}: the stale port must be used`)
  }
})

test('TILT_START_PORT that is not a port number is refused before anything is probed or locked', async () => {
  for (const bad of ['abc', '0', '010', '65536', '12x', '-1']) {
    const tools = fakeTools()
    const result = await runScript({ tools, env: { TILT_START_PORT: bad } })
    assert.notEqual(result.status, 0, `TILT_START_PORT=${bad} must exit non-zero`)
    assert.match(result.stderr, new RegExp(bad.replace('-', '\\-')), `TILT_START_PORT=${bad}: the message must name the value`)
    assert.equal(callsOf(tools.log), '', `TILT_START_PORT=${bad}: no probe and no tilt call`)
    assert.equal(existsSync(tools.lockDir), false, `TILT_START_PORT=${bad}: no lock directory`)
  }
})

test('the search never probes or hands out a port above 65535', async () => {
  const busy = await listen(65535)
  const tools = fakeTools()
  try {
    const result = await runScript({ tools, env: { TILT_START_PORT: '65535' } })
    assert.notEqual(result.status, 0, 'the search must give up')
    assert.match(result.stderr, /no free port from 65535 to 65535/)
    assert.doesNotMatch(callsOf(tools.log), /^tilt /m, 'tilt must not be started')
    assert.doesNotMatch(callsOf(tools.log), /65536/, 'no port above 65535 may be probed')
  } finally {
    await busy.close()
  }
})
