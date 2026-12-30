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
// The script processes this file started and has not yet seen exit. A run that is still here when the file ends is killed.
const running = new Set()
after(() => {
  for (const child of running) killTree(child.pid)
  for (const dir of scratchDirs) rmSync(dir, { recursive: true, force: true })
})

// The pid and every process below it, from pgrep, while they are alive. Used only for processes the test itself started.
function treePids(pid) {
  return [pid, ...childPids(pid).flatMap((kid) => treePids(kid))]
}

// SIGKILLs the pid and every process below it, by pid. Only for processes this test file started.
function killTree(pid) {
  for (const p of treePids(pid)) {
    try {
      process.kill(p, 'SIGKILL')
    } catch {
      // Already gone.
    }
  }
}

// Resolves or rejects with promise, but rejects after ms, and then kills the tree under pid, so a hung run cannot hang the suite.
function watchdog(promise, ms, pid, what) {
  let timer
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => {
      killTree(pid)
      reject(new Error(`timed out after ${ms} ms waiting for ${what}`))
    }, ms)
  })
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer))
}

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

// Holds listeners on `count` consecutive 127.0.0.1 ports, so the script must skip past them. Each port stays bound from the
// moment it is taken, so no port is given back and bound again, which is the window another process (storybook.test.mjs
// runs in parallel with this file and holds consecutive ports too) could use. On a conflict only this call's listeners are
// closed, and the search restarts just past the port that conflicted.
async function holdConsecutive(count) {
  let base = await freePort()
  for (let attempt = 0; attempt < 200; attempt++) {
    if (base + count > 65535) base = 20000
    const held = []
    let conflict = -1
    for (let i = 0; i < count && conflict === -1; i++) {
      try {
        held.push(await listen(base + i))
      } catch {
        conflict = i
      }
    }
    if (conflict === -1) return { first: base, close: () => Promise.all(held.map((h) => h.close())) }
    await Promise.all(held.map((h) => h.close()))
    base += conflict + 1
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

function isAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

// The pids of the direct children of pid, from pgrep. Used only for processes the test itself started.
function childPids(pid) {
  return spawnSync('pgrep', ['-P', String(pid)], { encoding: 'utf8' })
    .stdout.split('\n')
    .filter(Boolean)
    .map(Number)
}

// True when another open file holds the lock on file, checked with the lock tool the script uses. The check does not wait.
// lockf -k keeps the file, which a plain lockf run would remove.
const hasLockf = spawnSync('/bin/sh', ['-c', 'command -v lockf'], { encoding: 'utf8' }).status === 0
function lockHeld(file) {
  if (hasLockf) return spawnSync('lockf', ['-k', '-s', '-t', '0', file, 'true']).status === 75
  return spawnSync('flock', ['-n', file, 'true']).status === 1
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
// FAKE_TILT_SHUTDOWN keeps the fake alive that many seconds after its first signal, as a Tilt that is shutting down is, so a
// second signal is still logged. Without it the fake exits at once.
let exiting = false
for (const name of Object.keys(codes)) {
  process.on('SIG' + name, () => {
    fs.appendFileSync(process.env.CALLS_LOG, 'signal ' + name + '\\n')
    if (!exiting) {
      exiting = true
      setTimeout(() => process.exit(codes[name]), 1000 * Number(process.env.FAKE_TILT_SHUTDOWN || 0))
    }
  })
}
fs.appendFileSync(process.env.CALLS_LOG, 'tilt ' + process.argv.slice(2).join(' ') + '\\n')
fs.appendFileSync(process.env.CALLS_LOG, 'argv ' + JSON.stringify(process.argv.slice(2)) + '\\n')
fs.appendFileSync(process.env.CALLS_LOG, 'tilt-pid ' + process.pid + '\\n')
fs.appendFileSync(process.env.CALLS_LOG, 'parent ' + process.ppid + '\\n')
fs.writeSync(1, 'TILT-STARTED\\n')
// FAKE_TILT_LISTEN keeps a listener on the --port tilt was given, so the probe sees a running Tilt.
if (process.env.FAKE_TILT_LISTEN) {
  require('node:net').createServer().listen(Number(process.argv[process.argv.indexOf('--port') + 1]), '127.0.0.1')
}
// FAKE_TILT_LISTEN_AFTER does the same after that many seconds, so the Tilt is started but not yet bound for a while.
if (process.env.FAKE_TILT_LISTEN_AFTER) {
  const port = Number(process.argv[process.argv.indexOf('--port') + 1])
  setTimeout(() => require('node:net').createServer().listen(port, '127.0.0.1'), 1000 * Number(process.env.FAKE_TILT_LISTEN_AFTER))
}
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
// The script is detached: it gets no controlling terminal, so a test run from a terminal never gives it one. done rejects,
// and kills the script and its tilt by pid, if the script has not exited within 30 seconds.
function startScript({ tools, log = tools.log, args = [], env = {}, scriptPath = script, cwd = root }) {
  const childEnv = { ...process.env, PATH: `${tools.bin}${path.delimiter}${process.env.PATH}`, CALLS_LOG: log, TILT_PORT_LOCK_DIR: tools.lockDir }
  for (const key of ['TILT_PORT', 'TILT_START_PORT', 'INIT_CWD', 'npm_lifecycle_event', 'FAKE_TILT_HOLD', 'FAKE_TILT_STATUS', 'FAKE_TILT_LISTEN', 'FAKE_TILT_LISTEN_AFTER', 'FAKE_TILT_SHUTDOWN']) delete childEnv[key]
  Object.assign(childEnv, env)
  const child = spawn(scriptPath, args, { cwd, env: childEnv, detached: true })
  running.add(child)
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (chunk) => (stdout += chunk))
  child.stderr.on('data', (chunk) => (stderr += chunk))
  const exited = new Promise((resolve, reject) => {
    child.on('error', reject)
    // 'exit', not 'close': a leftover grandchild that holds the stdout pipe must not hang the test.
    child.on('exit', (status) => {
      running.delete(child)
      resolve({ status, stdout, stderr })
    })
  })
  const done = watchdog(exited, 30000, child.pid, `${scriptPath} to exit`)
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

// A PATH directory holding only sh and dirname, plus the named fake commands. Used to hide nc, tilt or the lock tool.
function minimalBin(tools, names) {
  const dir = path.join(tools.dir, 'minimal')
  mkdirSync(dir)
  for (const name of ['sh', 'dirname']) {
    symlinkSync(spawnSync('/bin/sh', ['-c', `command -v ${name}`], { encoding: 'utf8' }).stdout.trim(), path.join(dir, name))
  }
  for (const name of names) symlinkSync(path.join(tools.bin, name), path.join(dir, name))
  return dir
}

const portOf = (log) => Number(/^tilt up --port (\d+)$/m.exec(callsOf(log))[1])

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
    // Only the held port is known to be taken: another test may hold the next one, so the script must just go past this one.
    const port = portOf(tools.log)
    assert.ok(port > busy.first, `the script must skip the held port ${busy.first}, got ${port}`)
  } finally {
    await busy.close()
  }
})

test('two runs started at the same moment get two different ports', async () => {
  const tools = fakeTools()
  const start = await freePort()
  const logA = path.join(tools.dir, 'a.log')
  const logB = path.join(tools.dir, 'b.log')
  // Each fake tilt holds its port for 3 seconds, so both runs are still up when the second one probes.
  const env = { TILT_START_PORT: String(start), FAKE_TILT_HOLD: '3' }
  const a = startScript({ tools, log: logA, env })
  const b = startScript({ tools, log: logB, env })
  await waitFor(() => /^tilt up/m.test(callsOf(logA)) && /^tilt up/m.test(callsOf(logB)), 10000, 'both tilt up calls')
  assert.notEqual(portOf(logA), portOf(logB), 'both runs must not use the same port')
  const [resultA, resultB] = await Promise.all([a.done, b.done])
  assert.equal(resultA.status, 0, resultA.stderr)
  assert.equal(resultB.status, 0, resultB.stderr)
})

test('a live holder\'s port is refused for an explicit TILT_PORT, and the search skips it', async () => {
  const tools = fakeTools()
  const start = await freePort()
  const logHolder = path.join(tools.dir, 'holder.log')
  const logExplicit = path.join(tools.dir, 'explicit.log')
  const logSearch = path.join(tools.dir, 'search.log')
  // The holder's fake tilt listens nowhere, so the probe sees the port free: only its lock keeps the others out.
  const holder = startScript({ tools, log: logHolder, env: { TILT_START_PORT: String(start), FAKE_TILT_HOLD: '4' } })
  await waitFor(() => /^tilt up/m.test(callsOf(logHolder)), 10000, 'the holder tilt up call')
  const explicit = await runScript({ tools, log: logExplicit, env: { TILT_PORT: String(start) } })
  assert.notEqual(explicit.status, 0, 'a TILT_PORT held by a live run must be refused')
  assert.match(explicit.stderr, new RegExp(`TILT_PORT=${start}`))
  assert.doesNotMatch(callsOf(logExplicit), /^tilt /m, 'tilt must not be started for a held port')
  const searched = await runScript({ tools, log: logSearch, env: { TILT_START_PORT: String(start) } })
  assert.equal(searched.status, 0, searched.stderr)
  assert.notEqual(portOf(logSearch), start, 'the search must skip the held port')
  const holderResult = await holder.done
  assert.equal(holderResult.status, 0, holderResult.stderr)
})

test('a run killed with SIGKILL, with the tilt it started, leaves a port that a later run takes at once', async () => {
  const tools = fakeTools()
  const start = await freePort()
  const run = startScript({ tools, env: { TILT_START_PORT: String(start), FAKE_TILT_HOLD: '30' } })
  await waitFor(() => /^tilt up/m.test(callsOf(tools.log)), 10000, 'the tilt up call')
  const [tilt] = childPids(run.child.pid)
  assert.ok(tilt, 'the script must have started tilt')
  run.child.kill('SIGKILL')
  process.kill(tilt, 'SIGKILL')
  await run.done
  await waitFor(() => !isAlive(tilt), 10000, 'the killed tilt to exit')
  // No cleanup step runs between the kill and this run: the port must be free from the kernel's release alone.
  // The later run has its own log, so the first run's tilt up line cannot satisfy the check.
  const logAgain = path.join(tools.dir, 'again.log')
  const again = await runScript({ tools, log: logAgain, env: { TILT_START_PORT: String(start) } })
  assert.equal(again.status, 0, again.stderr)
  assert.equal(portOf(logAgain), start, 'the later run must take the killed run\'s port')
})

test('after the script is SIGKILLed while its tilt still listens, a second run does not take that port', async () => {
  const tools = fakeTools()
  const start = await freePort()
  const run = startScript({ tools, env: { TILT_START_PORT: String(start), FAKE_TILT_HOLD: '30', FAKE_TILT_LISTEN: '1' } })
  await waitFor(() => /^tilt up/m.test(callsOf(tools.log)), 10000, 'the tilt up call')
  const [tilt] = childPids(run.child.pid)
  assert.ok(tilt, 'the script must have started tilt')
  run.child.kill('SIGKILL')
  await run.done
  try {
    assert.equal(isAlive(tilt), true, 'tilt must still be running after the script is killed')
    await waitFor(async () => !(await isFree(start)), 10000, 'the still-running tilt to listen')
    // The lock went with the script, so the probe is what refuses the port: the Tilt still listens on it.
    const logAgain = path.join(tools.dir, 'again.log')
    const again = await runScript({ tools, log: logAgain, env: { TILT_START_PORT: String(start) } })
    assert.equal(again.status, 0, again.stderr)
    assert.notEqual(portOf(logAgain), start, 'the second run must not take the port of the Tilt still listening on it')
    const explicit = await runScript({ tools, log: path.join(tools.dir, 'explicit.log'), env: { TILT_PORT: String(start) } })
    assert.notEqual(explicit.status, 0, 'an explicit TILT_PORT on that port must be refused')
  } finally {
    // Only the fake tilt this test started, by its pid.
    if (isAlive(tilt)) process.kill(tilt, 'SIGKILL')
    await waitFor(() => !isAlive(tilt), 10000, 'the killed tilt to exit')
  }
})

// Documented behaviour, not a fix. The lock goes with the killed script and the probe sees nothing until the Tilt binds, so
// this passes at HEAD and no red-first step exists for it.
test('a script killed before its Tilt listens: in that window a second run takes the port', async () => {
  const tools = fakeTools()
  const start = await freePort()
  // The fake tilt starts, stays silent for 6 seconds, and is still alive when the second run starts.
  const run = startScript({ tools, env: { TILT_START_PORT: String(start), FAKE_TILT_HOLD: '30', FAKE_TILT_LISTEN_AFTER: '6' } })
  await waitFor(() => /^tilt up/m.test(callsOf(tools.log)), 10000, 'the tilt up call')
  const [tilt] = childPids(run.child.pid)
  assert.ok(tilt, 'the script must have started tilt')
  try {
    run.child.kill('SIGKILL')
    await run.done
    assert.equal(isAlive(tilt), true, 'tilt must still be running after the script is killed')
    assert.equal(await isFree(start), true, 'tilt must not listen yet, which is the window')
    const logAgain = path.join(tools.dir, 'again.log')
    const again = await runScript({ tools, log: logAgain, env: { TILT_START_PORT: String(start) } })
    assert.equal(again.status, 0, again.stderr)
    assert.equal(portOf(logAgain), start, 'in the window the second run takes the port, as documented')
  } finally {
    // Only the fake tilt this test started, by its pid.
    if (isAlive(tilt)) process.kill(tilt, 'SIGKILL')
    await waitFor(() => !isAlive(tilt), 10000, 'the killed tilt to exit')
  }
})

test('a child that tilt leaves running after tilt exits does not keep the port locked', async () => {
  const tools = fakeTools()
  const start = await freePort()
  // A shell fake tilt, since a shell passes fd 9 to its background child as Go's Tilt does, and as a node child does not.
  // It starts sleep 60 in the background, logs its pid, and exits at once while the sleep runs on.
  writeFileSync(path.join(tools.bin, 'tilt'), `#!/bin/sh
printf 'tilt %s\\n' "$*" >> "$CALLS_LOG"
sleep 60 &
printf 'child %s\\n' "$!" >> "$CALLS_LOG"
`)
  chmodSync(path.join(tools.bin, 'tilt'), 0o755)
  const run = startScript({ tools, env: { TILT_START_PORT: String(start) } })
  const result = await run.done
  const kid = Number(/^child (\d+)$/m.exec(callsOf(tools.log))?.[1])
  assert.ok(kid, 'the fake tilt must have started its child')
  try {
    assert.equal(result.status, 0, result.stderr)
    assert.equal(isAlive(kid), true, 'the child must still be running once tilt has exited')
    // The child (a sleep, which does not listen) must not hold the port lock: a fresh run takes the same port at once.
    // The later run's tilt does nothing but log its call, so it starts no second child.
    writeFileSync(path.join(tools.bin, 'tilt'), '#!/bin/sh\nprintf \'tilt %s\\n\' "$*" >> "$CALLS_LOG"\n')
    const logAgain = path.join(tools.dir, 'again.log')
    const again = await runScript({ tools, log: logAgain, env: { TILT_START_PORT: String(start) } })
    assert.equal(again.status, 0, again.stderr)
    assert.equal(portOf(logAgain), start, 'the later run must take the port at once')
  } finally {
    // Only the child that the fake tilt of this test started, by its pid.
    process.kill(kid, 'SIGKILL')
  }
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

test('after TERM to the script, its port lock is released and a later run takes the port', async () => {
  const tools = fakeTools()
  const start = await freePort()
  const lock = path.join(tools.lockDir, String(start))
  const run = startScript({ tools, env: { TILT_START_PORT: String(start), FAKE_TILT_HOLD: '1' } })
  await waitFor(() => /^tilt up/m.test(callsOf(tools.log)), 10000, 'the tilt up call')
  run.child.kill('SIGTERM')
  await run.done
  assert.equal(lockHeld(lock), false, 'the lock must be released')
  const logAgain = path.join(tools.dir, 'again.log')
  const again = await runScript({ tools, log: logAgain, env: { TILT_START_PORT: String(start) } })
  assert.equal(again.status, 0, again.stderr)
  assert.equal(portOf(logAgain), start, 'the later run must take the released port')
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

test('with neither lockf nor flock on PATH, tilt-up.sh exits 1 before any probe, lock or tilt call', async () => {
  const tools = fakeTools()
  const result = await runScript({ tools, env: { PATH: minimalBin(tools, ['nc', 'tilt']) } })
  assert.equal(result.status, 1, result.stderr)
  assert.match(result.stderr, /lockf/)
  assert.match(result.stderr, /flock/)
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

test('README "Running with Tilt" says npm arguments go after --', () => {
  const text = readFileSync(readme, 'utf8')
  const start = text.indexOf('\n## Running with Tilt\n')
  const next = text.indexOf('\n## ', start + 1)
  const section = text.slice(start, next === -1 ? undefined : next)
  assert.match(section, /[Aa]rguments[^\n]*after `--`/, 'the section must say npm arguments come after --')
  assert.match(section, /npm run up -- --stream=false/)
})

test('README "Running with Tilt" finds a running Tilt\'s port with the lsof recipe, and no ps form that dumps every process', () => {
  const text = readFileSync(readme, 'utf8')
  const start = text.indexOf('\n## Running with Tilt\n')
  const next = text.indexOf('\n## ', start + 1)
  const section = text.slice(start, next === -1 ? undefined : next)
  // Checked on macOS: this lsof line lists the Tilt that listens on 127.0.0.1:<port>.
  assert.match(section, /lsof -nP -iTCP -sTCP:LISTEN \| grep tilt/, 'the section must give the lsof recipe that lists listening Tilts')
  assert.match(section, /ps -axo pid,args \| grep '\[t\]ilt up'/, 'the section must give the ps recipe for a Tilt started by tilt-up.sh')
  // On macOS -e means all processes, so `ps -ewwp <pid>` prints the whole process table, not one process.
  assert.doesNotMatch(section, /ps -ewwp/, 'the section must not give ps -ewwp, which lists every process on macOS')
  assert.doesNotMatch(section, /ps eww -p <pid>/, 'the section must not give a ps environment recipe that was not shown to work')
  // The lsof paragraph claims only what was checked: the port the Tilt listens on. It names no bind address (real Tilt may bind IPv6) and says nothing about what ps shows for a process's environment.
  assert.match(section, /To find the port of a Tilt/, 'the section must keep the lsof paragraph')
  const lsofParagraph = section.slice(section.indexOf('To find the port of a Tilt'))
  const lsofText = lsofParagraph.slice(0, lsofParagraph.indexOf('\n\n'))
  assert.match(lsofText, /shows the port it listens on/, 'the lsof paragraph must say the lsof line shows the port the Tilt listens on')
  assert.doesNotMatch(lsofText, /127\.0\.0\.1/, 'the lsof paragraph must not name a bind address')
  assert.doesNotMatch(lsofText, /did not show/, 'the lsof paragraph must not make a claim about what ps showed')
  assert.doesNotMatch(lsofText, /ps[^.\n]*environment/, 'the lsof paragraph must not say what ps shows for the environment, either way')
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

test('an unwritable TILT_PORT_LOCK_DIR is refused once, with one clear message, before any probe or tilt call', { skip: process.getuid?.() === 0 ? 'root can write to a read-only directory' : false }, async () => {
  const tools = fakeTools()
  const start = await freePort()
  mkdirSync(tools.lockDir)
  chmodSync(tools.lockDir, 0o555)
  try {
    const result = await runScript({ tools, env: { TILT_START_PORT: String(start) } })
    assert.equal(result.status, 1, result.stderr)
    assert.match(result.stderr, /TILT_PORT_LOCK_DIR/, 'the message must name TILT_PORT_LOCK_DIR')
    assert.equal(result.stderr.trim().split('\n').length, 1, `one line of output, got: ${result.stderr}`)
    assert.doesNotMatch(result.stderr, /Permission denied/)
    assert.equal(callsOf(tools.log), '', 'no probe and no tilt call')
  } finally {
    chmodSync(tools.lockDir, 0o755)
  }
})

// A writable lock directory holding a read-only lock file for port: the directory check passes, but the file cannot be opened.
function readOnlyLockFile(tools, port) {
  mkdirSync(tools.lockDir)
  const file = path.join(tools.lockDir, String(port))
  writeFileSync(file, '')
  chmodSync(file, 0o444)
  return file
}

test('a TILT_PORT whose lock file is unwritable is refused with a message naming the file, not as a held port, and tilt is not called', { skip: process.getuid?.() === 0 ? 'root can write to a read-only file' : false }, async () => {
  const tools = fakeTools()
  const port = await freePort()
  const file = readOnlyLockFile(tools, port)
  try {
    const result = await runScript({ tools, env: { TILT_PORT: String(port) } })
    assert.equal(result.status, 1, result.stderr)
    assert.ok(result.stderr.includes(`cannot write the lock file ${file}`), `the message must name the lock file ${file}, got: ${result.stderr}`)
    assert.equal(result.stderr.trim().split('\n').length, 1, `one line of output, got: ${result.stderr}`)
    assert.doesNotMatch(result.stderr, /holds that port/, 'an unwritable lock file is not a held port')
    assert.doesNotMatch(result.stderr, /Permission denied/)
    assert.doesNotMatch(callsOf(tools.log), /^tilt /m, 'no tilt call')
  } finally {
    chmodSync(file, 0o644)
  }
})

test('a search that reaches an unwritable lock file stops with a message naming the file, and does not skip to the next port', { skip: process.getuid?.() === 0 ? 'root can write to a read-only file' : false }, async () => {
  const tools = fakeTools()
  const start = await freePort()
  const file = readOnlyLockFile(tools, start)
  try {
    const result = await runScript({ tools, env: { TILT_START_PORT: String(start) } })
    assert.equal(result.status, 1, `an unwritable lock file is a hard error, not a skip, got status ${result.status}: ${result.stdout}`)
    assert.ok(result.stderr.includes(`cannot write the lock file ${file}`), `the message must name the lock file ${file}, got: ${result.stderr}`)
    assert.equal(result.stderr.trim().split('\n').length, 1, `one line of output, got: ${result.stderr}`)
    assert.doesNotMatch(result.stderr, /Permission denied/)
    assert.doesNotMatch(callsOf(tools.log), /^tilt /m, 'no tilt call, on this port or the next')
  } finally {
    chmodSync(file, 0o644)
  }
})

test('a relative TILT_PORT_LOCK_DIR is resolved from the caller\'s directory, not the repository root', async () => {
  const tools = fakeTools()
  const start = await freePort()
  const caller = path.join(tools.dir, 'caller')
  mkdirSync(caller)
  // The script must not write under the repository root. If the root already has this directory, the test leaves it alone.
  const stray = path.join(root, 'relative-locks')
  const strayExisted = existsSync(stray)
  try {
    const result = await runScript({ tools, cwd: caller, env: { TILT_START_PORT: String(start), TILT_PORT_LOCK_DIR: 'relative-locks', PWD: caller } })
    assert.equal(result.status, 0, result.stderr)
    assert.equal(existsSync(path.join(caller, 'relative-locks', String(start))), true, 'the lock file must be under the caller\'s directory')
    assert.equal(existsSync(path.join(stray, String(start))), false, 'the lock file must not be under the repository root')
  } finally {
    // Only the directory this test created in the repository root, if any.
    if (!strayExisted) rmSync(stray, { recursive: true, force: true })
  }
})

test('a bare all-digit argument, which npm run up passes on when --port is typed without --, is refused before any probe, lock or tilt call', async () => {
  const tools = fakeTools()
  const result = await runScript({ tools, args: ['9999'] })
  assert.notEqual(result.status, 0, 'the script must exit non-zero')
  assert.match(result.stderr, /a bare number is refused/, 'the message must say a bare number is refused, with that exact phrase')
  assert.match(result.stderr, /if it is a port, run TILT_PORT=9999 npm run up/, 'the port fix must be offered only as "if it is a port"')
  assert.match(result.stderr, /value of a tilt flag/, 'the message must name the tilt flag fix')
  assert.match(result.stderr, /join the flag and its value with =, for example --flag=N, where --flag is the flag you meant/, 'the message must say to join the flag and its value with = and show --flag=N for the flag the user meant')
  assert.doesNotMatch(result.stderr, /--webdev-port/, 'the message must not hardcode a flag that was not typed')
  assert.match(result.stderr, /npm run up -- /, 'the message must say npm run up takes arguments after --')
  assert.equal(callsOf(tools.log), '', 'no probe and no tilt call')
  assert.equal(existsSync(tools.lockDir), false, 'no lock directory')
})

test('a tilt flag with its value joined, --webdev-port=46764, reaches tilt up unchanged', async () => {
  const tools = fakeTools()
  const start = await freePort()
  const result = await runScript({ tools, args: ['--webdev-port=46764'], env: { TILT_START_PORT: String(start) } })
  assert.equal(result.status, 0, result.stderr)
  const argv = callsOf(tools.log).split('\n')
  assert.ok(argv.includes(`argv ${JSON.stringify(['up', '--port', String(start), '--webdev-port=46764'])}`), `tilt must get --webdev-port=46764 unchanged, got: ${argv}`)
})

test('arguments after -- reach tilt up unchanged, including one with a space', async () => {
  const tools = fakeTools()
  const start = await freePort()
  const result = await runScript({ tools, args: ['--stream=false', 'a b'], env: { TILT_START_PORT: String(start) } })
  assert.equal(result.status, 0, result.stderr)
  const argv = callsOf(tools.log).split('\n')
  assert.ok(argv.includes(`argv ${JSON.stringify(['up', '--port', String(start), '--stream=false', 'a b'])}`), `tilt must get the arguments unchanged, got: ${argv}`)
})

test('TERM, INT and HUP sent to the script reach tilt, and the lock is held until tilt has exited and released after', async () => {
  for (const [signal, name] of [['SIGTERM', 'TERM'], ['SIGINT', 'INT'], ['SIGHUP', 'HUP']]) {
    const tools = fakeTools()
    const start = await freePort()
    const lock = path.join(tools.lockDir, String(start))
    const run = startScript({ tools, env: { TILT_START_PORT: String(start), FAKE_TILT_HOLD: '5' } })
    await waitFor(() => /^tilt up/m.test(callsOf(tools.log)), 10000, 'the tilt up call')
    assert.equal(lockHeld(lock), true, `the lock must be held while tilt runs, before ${name}`)
    run.child.kill(signal)
    await run.done
    assert.match(callsOf(tools.log), new RegExp(`^signal ${name}$`, 'm'), `tilt must receive ${name}`)
    assert.equal(lockHeld(lock), false, `the lock must be released after ${name}`)
  }
})

// True when script(1), which runs a command under a pseudo-terminal, is on PATH, and python3 is there to hold the terminal.
// The terminal tests are skipped without both.
const hasScript = spawnSync('/bin/sh', ['-c', 'command -v script'], { encoding: 'utf8' }).status === 0
// script(1) has two command lines. BSD (macOS) takes the file then the command's argv. util-linux (Linux) takes the command
// as one shell string after -c, and -e makes it exit with the command's status. Only util-linux accepts --version.
const utilLinuxScript = spawnSync('script', ['--version'], { encoding: 'utf8' }).status === 0
const shellQuote = (word) => `'${word.replaceAll("'", `'\\''`)}'`
const scriptCommand = (...argv) =>
  utilLinuxScript
    ? ['script', '-q', '-e', '-c', `exec ${argv.map(shellQuote).join(' ')}`, '/dev/null']
    : ['script', '-q', '/dev/null', ...argv]
const hasPython = spawnSync('/bin/sh', ['-c', 'command -v python3'], { encoding: 'utf8' }).status === 0
const hasTerminal = hasScript && hasPython

// Opens a pseudo-terminal, runs the command argv on its slave and copies stdin to the terminal and its output back. script(1)
// needs a terminal on stdin, which node cannot give a child, so this bridge holds one. Ctrl-C is then the byte \x03 written to
// the bridge's stdin, which the terminal turns into INT for its foreground process group, as a keyboard does.
const PTY_BRIDGE = `
import os, pty, select, subprocess, sys
m, s = pty.openpty()
p = subprocess.Popen(sys.argv[1:], stdin=s, stdout=s, stderr=s, start_new_session=True)
os.close(s)
open_in = True
while True:
    r, _, _ = select.select([m] + ([0] if open_in else []), [], [], 0.1)
    if m in r:
        try:
            data = os.read(m, 4096)
        except OSError:
            break
        if not data:
            break
        os.write(1, data)
    if open_in and 0 in r:
        data = os.read(0, 4096)
        if data:
            os.write(m, data)
        else:
            open_in = False
p.wait()
sys.exit(p.returncode if p.returncode >= 0 else 128)
`

// Runs command under a terminal, with the same environment startScript uses. Returns the bridge's handle, a type(text) that
// writes to the terminal, the output so far, and done, which resolves with the bridge's status (the command's status) and
// the output. Like startScript, done kills the tree by pid if it has not finished within 30 seconds.
function startTerminal({ tools, env = {}, command }) {
  const childEnv = { ...process.env, PATH: `${tools.bin}${path.delimiter}${process.env.PATH}`, CALLS_LOG: tools.log, TILT_PORT_LOCK_DIR: tools.lockDir }
  for (const key of ['TILT_PORT', 'TILT_START_PORT', 'INIT_CWD', 'npm_lifecycle_event', 'FAKE_TILT_HOLD', 'FAKE_TILT_STATUS', 'FAKE_TILT_LISTEN', 'FAKE_TILT_LISTEN_AFTER', 'FAKE_TILT_SHUTDOWN']) delete childEnv[key]
  Object.assign(childEnv, env)
  const bridge = spawn('python3', ['-I', '-c', PTY_BRIDGE, ...command], { cwd: root, env: childEnv, detached: true })
  running.add(bridge)
  let output = ''
  bridge.stdout.on('data', (chunk) => (output += chunk))
  bridge.stderr.on('data', (chunk) => (output += chunk))
  const exited = new Promise((resolve, reject) => {
    bridge.on('error', reject)
    bridge.on('exit', (status) => {
      running.delete(bridge)
      resolve({ status, output })
    })
  })
  return {
    bridge,
    type: (text) => bridge.stdin.write(text),
    output: () => output,
    done: watchdog(exited, 30000, bridge.pid, 'the terminal run to exit'),
  }
}

// Counts the lines of the log that equal text.
const countLines = (log, text) => callsOf(log).split('\n').filter((line) => line === text).length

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
  const [command, ...args] = scriptCommand('/bin/sh', script)
  const child = spawn(command, args, { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true })
  running.add(child)
  child.stdout.on('data', () => {})
  child.stderr.on('data', () => {})
  const exited = new Promise((resolve) => child.on('exit', () => { running.delete(child); resolve() }))
  let timer
  let stuckState = ''
  const timedOut = await Promise.race([exited.then(() => false), new Promise((resolve) => { timer = setTimeout(() => resolve(true), 15000) })])
  clearTimeout(timer)
  let log = ''
  try {
    if (timedOut) {
      // Record the stuck state, then stop the run by pid in finally below.
      const pid = /^tilt-pid (\d+)$/m.exec(callsOf(tools.log))?.[1]
      if (pid) stuckState = spawnSync('ps', ['-o', 'stat=', '-p', pid], { encoding: 'utf8' }).stdout.trim()
    }
    log = callsOf(tools.log)
    assert.equal(timedOut, false, `tilt-up.sh must finish, and it hung with tilt in state "${stuckState}" (T is stopped). Log: ${log}`)
    assert.match(log, /^tilt-tty yes$/m, 'tilt must have the terminal as its stdin')
    const state = /^tilt-stat-after (.*)$/m.exec(log)
    assert.ok(state, `tilt must write its state after reading stdin. Log: ${log}`)
    assert.doesNotMatch(state[1], /T/, `tilt must not be stopped, its state was "${state[1]}"`)
  } finally {
    // Only the processes this test started, by pid: the script run under script(1), and the fake tilt it logged.
    const tiltPid = Number(/^tilt-pid (\d+)$/m.exec(callsOf(tools.log))?.[1] || 0)
    if (child.exitCode === null && child.signalCode === null) killTree(child.pid)
    if (tiltPid && isAlive(tiltPid)) process.kill(tiltPid, 'SIGKILL')
    await exited
  }
})

// The pids the fake tilt logged: its own, and its parent, which is the script.
const fakePids = (log) => ({
  tilt: Number(/^tilt-pid (\d+)$/m.exec(callsOf(log))?.[1] || 0),
  script: Number(/^parent (\d+)$/m.exec(callsOf(log))?.[1] || 0),
})

test('Ctrl-C in the terminal reaches Tilt once: the script forwards no second INT', { skip: hasTerminal ? false : 'script(1) or python3 is not on PATH' }, async () => {
  const tools = fakeTools()
  const start = await freePort()
  // FAKE_TILT_SHUTDOWN keeps the fake tilt alive for a second after its INT, so a second INT would be logged too.
  const env = { TILT_START_PORT: String(start), FAKE_TILT_HOLD: '30', FAKE_TILT_SHUTDOWN: '1' }
  // The script is the terminal's foreground job, so Ctrl-C sends INT to the script and to Tilt, which share its group.
  const run = startTerminal({ tools, env, command: scriptCommand('/bin/sh', script) })
  try {
    await waitFor(() => /^tilt up/m.test(callsOf(tools.log)), 10000, 'the tilt up call')
    const { tilt } = fakePids(tools.log)
    assert.ok(tilt, 'the fake tilt must log its pid')
    run.type('\x03')
    await waitFor(() => !isAlive(tilt), 15000, 'the fake tilt to exit after Ctrl-C')
    const result = await run.done
    assert.equal(countLines(tools.log, 'signal INT'), 1, `Tilt must receive exactly one INT from Ctrl-C, got:\n${callsOf(tools.log)}\nterminal output: ${JSON.stringify(result.output)}`)
  } finally {
    killTree(run.bridge.pid)
    const { tilt } = fakePids(tools.log)
    if (tilt && isAlive(tilt)) process.kill(tilt, 'SIGKILL')
    await run.done.catch(() => {})
  }
})

test('kill -INT sent to the script from another process reaches Tilt once, when the script is not the foreground job', { skip: hasTerminal ? false : 'script(1) or python3 is not on PATH' }, async () => {
  const tools = fakeTools()
  const start = await freePort()
  const env = { TILT_START_PORT: String(start), FAKE_TILT_HOLD: '30', FAKE_TILT_SHUTDOWN: '1' }
  // perl forks the script into a process group of its own, which is not the terminal's foreground group (the foreground job is
  // perl). There the terminal does not send Ctrl-C to the script, so the script is the one that forwards INT.
  const perlFork = 'my $p = fork; if (!$p) { setpgrp(0, 0); exec @ARGV } waitpid($p, 0); exit($? >> 8)'
  const run = startTerminal({ tools, env, command: ['perl', '-e', perlFork, '/bin/sh', script] })
  try {
    await waitFor(() => /^tilt up/m.test(callsOf(tools.log)), 10000, 'the tilt up call')
    const { tilt, script: scriptPid } = fakePids(tools.log)
    assert.ok(tilt && scriptPid, 'the fake tilt must log its pid and its parent')
    process.kill(scriptPid, 'SIGINT')
    await waitFor(() => !isAlive(tilt), 15000, 'the fake tilt to exit after kill -INT')
    const result = await run.done
    assert.equal(countLines(tools.log, 'signal INT'), 1, `Tilt must receive exactly one INT from kill -INT, got:\n${callsOf(tools.log)}\nterminal output: ${JSON.stringify(result.output)}`)
  } finally {
    killTree(run.bridge.pid)
    const { tilt } = fakePids(tools.log)
    if (tilt && isAlive(tilt)) process.kill(tilt, 'SIGKILL')
    await run.done.catch(() => {})
  }
})

test('README "Running with Tilt" passes a port through npm with TILT_PORT, not --port', () => {
  const text = readFileSync(readme, 'utf8')
  const start = text.indexOf('\n## Running with Tilt\n')
  const next = text.indexOf('\n## ', start + 1)
  const section = text.slice(start, next === -1 ? undefined : next)
  assert.match(section, /TILT_PORT=\S+ npm run up/, 'the section must show a port passed with TILT_PORT through npm run up')
  // Within one sentence only: the step is one long line, and "the script refuses --port" may follow an npm run up mention.
  assert.doesNotMatch(section, /npm run up[^\n.]*--port/, 'the section must not tell the reader to pass --port through npm')
})

test('README "Running with Tilt" does not say INT sent to the script alone is forwarded to Tilt', () => {
  const text = readFileSync(readme, 'utf8')
  const start = text.indexOf('\n## Running with Tilt\n')
  const next = text.indexOf('\n## ', start + 1)
  const section = text.slice(start, next === -1 ? undefined : next)
  assert.doesNotMatch(section, /TERM, INT and HUP sent to the script are forwarded/)
  assert.match(section, /Ctrl-C/, 'the section must say Ctrl-C from the terminal is what reaches Tilt for INT')
  assert.match(section, /INT[^.\n]*(ignored|terminal)/, 'the section must say INT to the script alone is ignored, or that it comes from the terminal')
})

test('README "Running with Tilt" says --port overrides TILT_PORT, so a Tilt started with --port is on that port', () => {
  const text = readFileSync(readme, 'utf8')
  const start = text.indexOf('\n## Running with Tilt\n')
  const next = text.indexOf('\n## ', start + 1)
  const section = text.slice(start, next === -1 ? undefined : next)
  assert.match(section, /--port[^\n]*overrides[^\n]*TILT_PORT/, 'the section must say --port overrides TILT_PORT')
})

test('a script run directly, with INIT_CWD inherited from an outer npm run, resolves a relative TILT_PORT_LOCK_DIR from PWD, not INIT_CWD', async () => {
  const tools = fakeTools()
  const start = await freePort()
  const scratchPwd = path.join(tools.dir, 'pwd')
  const outer = path.join(tools.dir, 'outer')
  mkdirSync(scratchPwd)
  mkdirSync(outer)
  // No npm_lifecycle_event: this is a direct run, so INIT_CWD is not npm's and the caller's directory is PWD.
  const result = await runScript({ tools, cwd: scratchPwd, env: { TILT_START_PORT: String(start), TILT_PORT_LOCK_DIR: 'relative-locks', INIT_CWD: outer, PWD: scratchPwd } })
  assert.equal(result.status, 0, result.stderr)
  assert.equal(existsSync(path.join(scratchPwd, 'relative-locks', String(start))), true, 'the lock file must be under PWD')
  assert.equal(existsSync(path.join(outer, 'relative-locks')), false, 'the lock must not be under INIT_CWD when npm did not run the script')
})

test('a relative TILT_PORT_LOCK_DIR run through npm is resolved from INIT_CWD, where npm was run, not from the repository root', async () => {
  const tools = fakeTools()
  const start = await freePort()
  const caller = path.join(tools.dir, 'caller')
  mkdirSync(caller)
  // npm runs the script from the repository root (PWD), sets npm_lifecycle_event, and sets INIT_CWD to the directory the user ran npm in.
  const stray = path.join(root, 'relative-locks')
  const strayExisted = existsSync(stray)
  try {
    const result = await runScript({ tools, env: { TILT_START_PORT: String(start), TILT_PORT_LOCK_DIR: 'relative-locks', INIT_CWD: caller, PWD: root, npm_lifecycle_event: 'up' } })
    assert.equal(result.status, 0, result.stderr)
    assert.equal(existsSync(path.join(caller, 'relative-locks', String(start))), true, 'the lock file must be under INIT_CWD')
    assert.equal(existsSync(path.join(stray, String(start))), false, 'the lock file must not be under the repository root')
  } finally {
    // Only the directory this test created in the repository root, if any.
    if (!strayExisted) rmSync(stray, { recursive: true, force: true })
  }
})

test('the search gives up after 100 ports: with 100 held, the script names the range, exits 1, and starts no tilt', async () => {
  const held = await holdConsecutive(100)
  const tools = fakeTools()
  try {
    const result = await runScript({ tools, env: { TILT_START_PORT: String(held.first) } })
    assert.equal(result.status, 1, result.stderr)
    assert.ok(result.stderr.includes(`no free port from ${held.first} to ${held.first + 99} for Tilt`), `the message must name the 100-port range, got: ${result.stderr}`)
    assert.doesNotMatch(callsOf(tools.log), /^tilt /m, 'no tilt call')
  } finally {
    await held.close()
  }
})

test('the search never goes past 65535: with 65530 to 65535 held, the script names that range, exits 1, and starts no tilt', async (t) => {
  const held = []
  try {
    for (let port = 65530; port <= 65535; port++) held.push(await listen(port))
  } catch (err) {
    await Promise.all(held.map((h) => h.close()))
    t.skip(`this machine will not bind 65530 to 65535 (${err.code})`)
    return
  }
  const tools = fakeTools()
  try {
    const result = await runScript({ tools, env: { TILT_START_PORT: '65530' } })
    assert.equal(result.status, 1, result.stderr)
    assert.ok(result.stderr.includes('no free port from 65530 to 65535 for Tilt'), `the message must name 65530 to 65535, got: ${result.stderr}`)
    assert.doesNotMatch(callsOf(tools.log), /^tilt /m, 'no tilt call, and no port above 65535')
  } finally {
    await Promise.all(held.map((h) => h.close()))
  }
})

test('TERM to the script does not end it before tilt has exited: the script waits until the tilt that is shutting down is gone', async () => {
  const tools = fakeTools()
  const start = await freePort()
  // A shell fake tilt that takes a second to shut down after TERM, writes a marker, and exits 0.
  writeFileSync(path.join(tools.bin, 'tilt'), `#!/bin/sh
trap 'printf "signal TERM\\n" >> "$CALLS_LOG"; sleep 1; printf "tilt-exited\\n" >> "$CALLS_LOG"; exit 0' TERM
printf 'tilt %s\\n' "$*" >> "$CALLS_LOG"
while :; do sleep 0.1; done
`)
  chmodSync(path.join(tools.bin, 'tilt'), 0o755)
  const run = startScript({ tools, env: { TILT_START_PORT: String(start) } })
  let tilt = 0
  try {
    await waitFor(() => /^tilt up/m.test(callsOf(tools.log)), 10000, 'the tilt up call')
    // The fake tilt is the script's only child, so its pid is the script's child now, before TERM.
    tilt = childPids(run.child.pid)[0] || 0
    assert.ok(tilt, 'the script must have started the fake tilt')
    run.child.kill('SIGTERM')
    const result = await run.done
    assert.match(callsOf(tools.log), /^tilt-exited$/m, `the script exited (status ${result.status}) before tilt had exited`)
  } finally {
    // Only the script and the fake tilt this test started, by pid, on every path.
    killTree(run.child.pid)
    if (tilt && isAlive(tilt)) process.kill(tilt, 'SIGKILL')
  }
})

test('the script exits with the status tilt exited with when no signal was sent', async () => {
  const tools = fakeTools()
  const start = await freePort()
  const result = await runScript({ tools, env: { TILT_START_PORT: String(start), FAKE_TILT_STATUS: '3' } })
  assert.equal(result.status, 3, result.stderr)
})

test('a TILT_PORT with a leading zero is refused before any probe or tilt call', async () => {
  for (const bad of ['010350', '01350']) {
    const tools = fakeTools()
    const result = await runScript({ tools, env: { TILT_PORT: bad } })
    assert.equal(result.status, 1, `TILT_PORT=${bad} must exit 1, got ${result.status}: ${result.stderr}`)
    assert.ok(result.stderr.includes(`TILT_PORT must be a port number from 1 to 65535, got '${bad}'`), `TILT_PORT=${bad}: the message must name the value, got: ${result.stderr}`)
    assert.equal(callsOf(tools.log), '', `TILT_PORT=${bad}: no probe and no tilt call`)
  }
})

test('a TILT_START_PORT that is not a port number is refused before any probe, even when TILT_PORT is a free port', async () => {
  // 70000 is a number, so without the check the explicit TILT_PORT would be used and tilt started. abc is not a number at all.
  for (const bad of ['abc', '70000']) {
    const tools = fakeTools()
    const wanted = await freePort()
    const result = await runScript({ tools, env: { TILT_START_PORT: bad, TILT_PORT: String(wanted) } })
    assert.equal(result.status, 1, `TILT_START_PORT=${bad}: ${result.stderr}`)
    assert.ok(result.stderr.includes(`TILT_START_PORT must be a port number from 1 to 65535, got '${bad}'`), `TILT_START_PORT=${bad}: the message must name TILT_START_PORT, got: ${result.stderr}`)
    assert.equal(callsOf(tools.log), '', `TILT_START_PORT=${bad}: no probe and no tilt call`)
    assert.equal(existsSync(tools.lockDir), false, `TILT_START_PORT=${bad}: no lock directory`)
  }
})

test('empty TILT_PORT, TILT_START_PORT and TILT_PORT_LOCK_DIR count as unset: the search runs and nothing is refused', async () => {
  // TILT_PORT= falls back to the search, so it is not refused as a non-port value.
  const tools = fakeTools()
  const start = await freePort()
  const explicitEmpty = await runScript({ tools, env: { TILT_PORT: '', TILT_START_PORT: String(start) } })
  assert.equal(explicitEmpty.status, 0, explicitEmpty.stderr)
  assert.doesNotMatch(explicitEmpty.stderr, /TILT_PORT/, 'an empty TILT_PORT must not be named in an error')
  assert.equal(portOf(tools.log), start, 'the search must start at TILT_START_PORT')

  // TILT_START_PORT= falls back to the default start, 10350, and the search from there.
  const startEmpty = fakeTools()
  let expected = 10350
  while (!(await isFree(expected))) expected++
  const emptyStart = await runScript({ tools: startEmpty, env: { TILT_START_PORT: '' } })
  assert.equal(emptyStart.status, 0, emptyStart.stderr)
  assert.doesNotMatch(emptyStart.stderr, /TILT_START_PORT/)
  assert.equal(portOf(startEmpty.log), expected, 'an empty TILT_START_PORT must mean the default 10350')

  // TILT_PORT_LOCK_DIR= uses the default lock directory under TMPDIR, which this test points at its own scratch directory.
  const lockEmpty = fakeTools()
  const tmp = scratch()
  const lockStart = await freePort()
  const emptyLock = await runScript({ tools: lockEmpty, env: { TILT_PORT_LOCK_DIR: '', TMPDIR: tmp, TILT_START_PORT: String(lockStart) } })
  assert.equal(emptyLock.status, 0, emptyLock.stderr)
  assert.equal(existsSync(path.join(tmp, 'citations-needed-tilt-ports', String(lockStart))), true, 'the default lock directory under TMPDIR must hold the lock')
  assert.equal(existsSync(lockEmpty.lockDir), false, 'the empty value must not be used as a directory')
})

test('README "Running with Tilt" says to run npm run up in the foreground, not backgrounded with &, and not that Tilt reads the terminal unconditionally', () => {
  const text = readFileSync(readme, 'utf8')
  const start = text.indexOf('\n## Running with Tilt\n')
  const next = text.indexOf('\n## ', start + 1)
  const section = text.slice(start, next === -1 ? undefined : next)
  assert.match(section, /Run `npm run up` in the foreground, not with `&` from an interactive shell/, 'the section must say to run it in the foreground')
  assert.match(section, /may be stopped by the terminal/, 'the section must say a backgrounded run may be stopped by the terminal')
  assert.doesNotMatch(section, /can read the terminal/, 'the section must not say Tilt can read the terminal without the foreground condition')
})

test('the README and the script header note that TERM and HUP are forwarded, not under nohup', () => {
  const note = '(not under nohup, which ignores HUP)'
  assert.ok(readFileSync(readme, 'utf8').includes(note), 'the README must carry the nohup note')
  assert.ok(readFileSync(script, 'utf8').includes(note), 'the script header must carry the nohup note')
})

test('npm run up is the script, and the README tells readers to use it', () => {
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
  assert.equal(pkg.scripts.up, 'scripts/tilt-up.sh')
  assert.match(readFileSync(readme, 'utf8'), /`npm run up`/)
})
