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
// The fake tilt is a node script that handles TERM, INT and HUP, and on each one appends "signal <NAME>" to CALLS_LOG and
// exits. A shell fake cannot do this: a background job of a non-interactive sh starts with INT ignored, and a shell cannot
// install a handler for an ignored signal, while Tilt (written in Go) installs one. The fake tilt otherwise appends its
// arguments to CALLS_LOG, echoes TILT-STARTED to stdout, exits after FAKE_TILT_HOLD seconds (default 0) with
// FAKE_TILT_STATUS (default 0). The fake nc appends each probe to CALLS_LOG, then runs the real nc, so a test can see
// when the script probes.
function fakeTools() {
  const dir = scratch()
  const bin = path.join(dir, 'bin')
  mkdirSync(bin)
  const bodies = {
    tilt: `#!${process.execPath}
const fs = require('node:fs')
const codes = { TERM: 143, INT: 130, HUP: 129 }
// Each signal gets a handler, as Tilt's signal.Notify installs one even for a signal that was ignored on entry.
for (const name of Object.keys(codes)) {
  process.on('SIG' + name, () => {
    fs.appendFileSync(process.env.CALLS_LOG, 'signal ' + name + '\\n')
    process.exit(codes[name])
  })
}
fs.appendFileSync(process.env.CALLS_LOG, 'tilt ' + process.argv.slice(2).join(' ') + '\\n')
fs.appendFileSync(process.env.CALLS_LOG, 'argv ' + JSON.stringify(process.argv.slice(2)) + '\\n')
fs.writeSync(1, 'TILT-STARTED\\n')
setTimeout(() => process.exit(Number(process.env.FAKE_TILT_STATUS || 0)), 1000 * Number(process.env.FAKE_TILT_HOLD || 0))
`,
    nc: `#!/bin/sh\nprintf 'nc %s\\n' "$*" >> "$CALLS_LOG"\nexec '${realNc}' "$@"\n`,
  }
  for (const [name, body] of Object.entries(bodies)) {
    const file = path.join(bin, name)
    writeFileSync(file, body)
    chmodSync(file, 0o755)
  }
  return { bin, log: path.join(dir, 'calls.log'), lockDir: path.join(dir, 'locks'), dir }
}

// Starts tilt-up.sh with args and resolves its result when it exits. The child handle lets a test send signals.
// env is layered over the test environment, so it can override PATH or any TILT_ variable.
function startScript({ tools, log = tools.log, args = [], env = {}, scriptPath = script }) {
  const childEnv = { ...process.env, PATH: `${tools.bin}${path.delimiter}${process.env.PATH}`, CALLS_LOG: log, TILT_PORT_LOCK_DIR: tools.lockDir }
  for (const key of ['TILT_PORT', 'TILT_START_PORT', 'FAKE_TILT_HOLD', 'FAKE_TILT_STATUS']) delete childEnv[key]
  Object.assign(childEnv, env)
  const child = spawn(scriptPath, args, { cwd: root, env: childEnv })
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

test('README "Running with Tilt" says npm arguments go after -- and shows a ps command that prints the environment', () => {
  const text = readFileSync(readme, 'utf8')
  const start = text.indexOf('\n## Running with Tilt\n')
  const next = text.indexOf('\n## ', start + 1)
  const section = text.slice(start, next === -1 ? undefined : next)
  assert.match(section, /[Aa]rguments[^\n]*after `--`/, 'the section must say npm arguments come after --')
  assert.match(section, /npm run up -- --stream=false/)
  assert.match(section, /ps -ewwp <pid>|ps eww -p <pid>/, 'the section must give a ps command that shows the environment')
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

test('a bare all-digit argument, which npm run up passes on when --port is typed without --, is refused before any probe, lock or tilt call', async () => {
  const tools = fakeTools()
  const result = await runScript({ tools, args: ['9999'] })
  assert.notEqual(result.status, 0, 'the script must exit non-zero')
  assert.match(result.stderr, /TILT_PORT/, 'the message must say a port goes in TILT_PORT')
  assert.match(result.stderr, /npm run up -- /, 'the message must say npm run up takes arguments after --')
  assert.equal(callsOf(tools.log), '', 'no probe and no tilt call')
  assert.equal(existsSync(tools.lockDir), false, 'no lock directory')
})

test('arguments after -- reach tilt up unchanged, including one with a space', async () => {
  const tools = fakeTools()
  const start = await freePort()
  const result = await runScript({ tools, args: ['--stream=false', 'a b'], env: { TILT_START_PORT: String(start) } })
  assert.equal(result.status, 0, result.stderr)
  const argv = callsOf(tools.log).split('\n')
  assert.ok(argv.includes(`argv ${JSON.stringify(['up', '--port', String(start), '--stream=false', 'a b'])}`), `tilt must get the arguments unchanged, got: ${argv}`)
})

test('a live gate is never removed or moved while its owner is alive', async () => {
  const tools = fakeTools()
  const start = await freePort()
  const dead = await deadPid()
  mkdirSync(tools.lockDir, { recursive: true })
  writeFileSync(path.join(tools.lockDir, '.reclaim'), `${dead}\n`)
  // The gate names this test process, which stays alive for the whole test, so no run may touch it.
  const gate = path.join(tools.lockDir, `.reclaim-clear.${dead}`)
  const liveText = `${process.pid}\n`
  writeFileSync(gate, liveText)
  const read = () => {
    try {
      return readFileSync(gate, 'utf8')
    } catch {
      return null
    }
  }
  const run = startScript({ tools, env: { TILT_START_PORT: String(start) } })
  // Samples the gate every few ms while the script keeps trying for the reclaim lock, then stops the script.
  let absent = 0
  let changed = 0
  const until = Date.now() + 1500
  while (Date.now() < until) {
    const text = read()
    if (text === null) absent++
    else if (text !== liveText) changed++
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  run.child.kill('SIGTERM')
  await run.done
  assert.equal(absent, 0, 'the live gate must never be absent, that is removed or moved aside')
  assert.equal(changed, 0, 'the live gate must never change')
  assert.equal(read(), liveText, 'the live gate must still be there')
})

test('an empty reclaim lock is stale: it is cleared and a port is taken', async () => {
  const tools = fakeTools()
  const start = await freePort()
  mkdirSync(tools.lockDir, { recursive: true })
  writeFileSync(path.join(tools.lockDir, '.reclaim'), '')
  const result = await runScript({ tools, env: { TILT_START_PORT: String(start) } })
  assert.equal(result.status, 0, result.stderr)
  assert.match(callsOf(tools.log), new RegExp(`^tilt up --port ${start}$`, 'm'))
  assert.equal(existsSync(path.join(tools.lockDir, '.reclaim')), false, 'the empty reclaim lock must be removed')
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

// A copy of the script under test, in a scratch directory, with a sleep of `seconds` put in front of the line that clears a
// stale reclaim lock in take_mutex. That line is clear_stale_mutex in the current script and an unconditional rm -f in the
// script before the gate, so the same interleave runs against either one. Returns the copy's path.
function scriptWithPauseBeforeClear(seconds) {
  const text = readFileSync(script, 'utf8')
  const clear = /^ {6}(clear_stale_mutex "\$owner"|rm -f "\$mutex")$/m
  assert.match(text, clear, 'take_mutex must clear a stale reclaim lock on its own line')
  const dir = scratch()
  mkdirSync(path.join(dir, 'scripts'))
  const copy = path.join(dir, 'scripts', 'tilt-up.sh')
  writeFileSync(copy, text.replace(clear, (line) => `      sleep ${seconds}\n${line}`))
  chmodSync(copy, 0o755)
  return copy
}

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
  const c = startScript({ tools, log: logC, env, scriptPath: scriptWithPauseBeforeClear(1.5) })
  await new Promise((resolve) => setTimeout(resolve, 500))
  // B reads the same dead pid, clears the reclaim lock, takes it, and holds it for 3 s while it waits on the stale port.
  const b = startScript({ tools, log: logB, env: { ...env, TILT_UP_TEST_RECLAIM_PAUSE: '3' } })
  const [resultC, resultB] = await Promise.all([c.done, b.done])
  assert.equal(resultC.status, 0, resultC.stderr)
  assert.equal(resultB.status, 0, resultB.stderr)
  const portOf = (log) => Number(/^tilt up --port (\d+)$/m.exec(callsOf(log))[1])
  assert.notEqual(portOf(logB), portOf(logC), 'the two runs must not both take the stale port')
})

test('a gate left by a killed run does not block a dead reclaim lock: its port is reclaimed and used', async () => {
  // A run killed between taking the gate and clearing the reclaim lock leaves the gate behind. Both forms are tested: a
  // directory with no owner, as an older version of the script left it, and a file naming the dead run that took it.
  for (const gateForm of ['directory', 'file']) {
    const tools = fakeTools()
    const start = await freePort()
    const dead = await deadPid()
    const killedRun = await deadPid()
    const lock = path.join(tools.lockDir, String(start))
    mkdirSync(lock, { recursive: true })
    writeFileSync(path.join(lock, 'pid'), `${dead}\n`)
    writeFileSync(path.join(tools.lockDir, '.reclaim'), `${dead}\n`)
    const gate = path.join(tools.lockDir, `.reclaim-clear.${dead}`)
    if (gateForm === 'directory') mkdirSync(gate)
    else writeFileSync(gate, `${killedRun}\n`)
    const result = await runScript({ tools, env: { TILT_START_PORT: String(start) } })
    assert.equal(result.status, 0, `${gateForm} gate: ${result.stderr}`)
    assert.match(callsOf(tools.log), new RegExp(`^tilt up --port ${start}$`, 'm'), `${gateForm} gate: the reclaimed port must be used`)
  }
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

// True when script(1), which runs a command under a pseudo-terminal, is on PATH. The terminal test is skipped without it.
const hasScript = spawnSync('/bin/sh', ['-c', 'command -v script'], { encoding: 'utf8' }).status === 0

test('under a terminal, tilt-up.sh leaves Tilt running and gives it the terminal as stdin', { skip: hasScript ? false : 'script(1) is not on PATH' }, async () => {
  const tools = fakeTools()
  const start = await freePort()
  // A bash fake tilt, since it reads stdin with a timeout. It records its pid, whether stdin is a terminal, and its own
  // state (ps stat) before and after a read from stdin. A Tilt stopped by SIGTTIN never reaches the state-after line.
  writeFileSync(path.join(tools.bin, 'tilt'), `#!/bin/bash
printf 'tilt-pid %s\\n' "$$" >> "$CALLS_LOG"
printf 'tilt-tty %s\\n' "$([ -t 0 ] && echo yes || echo no)" >> "$CALLS_LOG"
printf 'tilt-stat-before %s\\n' "$(ps -o stat= -p $$)" >> "$CALLS_LOG"
read -t 2 x || true
printf 'tilt-stat-after %s\\n' "$(ps -o stat= -p $$)" >> "$CALLS_LOG"
`)
  chmodSync(path.join(tools.bin, 'tilt'), 0o755)
  const env = { ...process.env, PATH: `${tools.bin}${path.delimiter}${process.env.PATH}`, CALLS_LOG: tools.log, TILT_PORT_LOCK_DIR: tools.lockDir, TILT_START_PORT: String(start) }
  for (const key of ['TILT_PORT', 'FAKE_TILT_HOLD', 'FAKE_TILT_STATUS']) delete env[key]
  // script(1) needs a terminal or /dev/null as stdin, not a pipe, so stdin is /dev/null here.
  const child = spawn('script', ['-q', '/dev/null', '/bin/sh', script], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] })
  child.stdout.on('data', () => {})
  child.stderr.on('data', () => {})
  const exited = new Promise((resolve) => child.on('exit', resolve))
  let timer
  let stuckState = ''
  const timedOut = await Promise.race([exited.then(() => false), new Promise((resolve) => { timer = setTimeout(() => resolve(true), 15000) })])
  clearTimeout(timer)
  if (timedOut) {
    // Stop the stuck run ourselves, so the test does not leave processes behind. Only the fake tilt and script started here.
    const pid = /^tilt-pid (\d+)$/m.exec(callsOf(tools.log))?.[1]
    if (pid) stuckState = spawnSync('ps', ['-o', 'stat=', '-p', pid], { encoding: 'utf8' }).stdout.trim()
    if (pid) process.kill(Number(pid), 'SIGKILL')
    child.kill('SIGKILL')
    await exited
  }
  const log = callsOf(tools.log)
  assert.equal(timedOut, false, `tilt-up.sh must finish, and it hung with tilt in state "${stuckState}" (T is stopped). Log: ${log}`)
  assert.match(log, /^tilt-tty yes$/m, 'tilt must have the terminal as its stdin')
  const state = /^tilt-stat-after (.*)$/m.exec(log)
  assert.ok(state, `tilt must write its state after reading stdin. Log: ${log}`)
  assert.doesNotMatch(state[1], /T/, `tilt must not be stopped, its state was "${state[1]}"`)
})

test('npm run up is the script, and the README tells readers to use it', () => {
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
  assert.equal(pkg.scripts.up, 'scripts/tilt-up.sh')
  assert.match(readFileSync(readme, 'utf8'), /`npm run up`/)
})
