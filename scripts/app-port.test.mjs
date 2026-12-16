import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const script = path.join(root, 'scripts/app-port.sh')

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

// A port that was free a moment ago. The script's own probe is the real check.
async function freePort() {
  const l = await listen(0)
  const port = l.port
  await l.close()
  return port
}

// A scratch bin directory with a fake docker. `docker compose ... port app 3000` prints 127.0.0.1:PORT when the
// PORT_FILE exists (it holds the port) and exits 1 otherwise, which is what docker does when the app has no port.
function fakeDocker(dir, { publishedPort } = {}) {
  const bin = path.join(dir, 'bin')
  mkdirSync(bin)
  const portFile = path.join(dir, 'port')
  if (publishedPort !== undefined) writeFileSync(portFile, `${publishedPort}\n`)
  const body = `if [ -f '${portFile}' ]; then printf '127.0.0.1:%s\\n' "$(cat '${portFile}')"; exit 0; fi\nexit 1\n`
  const file = path.join(bin, 'docker')
  writeFileSync(file, `#!/bin/sh\n${body}`)
  chmodSync(file, 0o755)
  return bin
}

// Runs app-port.sh with PATH set to bin (and the system directories, unless withSystemPath is false).
function runPicker({ bin, env = {}, withNc = true }) {
  // Without nc, the PATH has only the fake docker. The script needs nothing else from PATH.
  const pathValue = withNc ? `${bin}:/usr/bin:/bin` : bin
  const { APP_PORT_START: _unused, ...base } = process.env
  const result = spawnSync('/bin/sh', [script], { cwd: root, encoding: 'utf8', env: { ...base, PATH: pathValue, ...env } })
  return { status: result.status, stdout: result.stdout, stderr: result.stderr }
}

test('app-port.sh prints the host port the running app already publishes', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'app-port-'))
  try {
    const bin = fakeDocker(dir, { publishedPort: 3777 })
    const result = runPicker({ bin })
    assert.equal(result.status, 0, result.stderr)
    assert.equal(result.stdout, '3777\n')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('with no app port published, app-port.sh prints the first free 127.0.0.1 port from APP_PORT_START', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'app-port-'))
  try {
    const bin = fakeDocker(dir)
    const start = await freePort()
    const result = runPicker({ bin, env: { APP_PORT_START: String(start) } })
    assert.equal(result.status, 0, result.stderr)
    assert.equal(result.stdout, `${start}\n`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('with APP_PORT_START unset, app-port.sh starts from 3100', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'app-port-'))
  try {
    const bin = fakeDocker(dir)
    const result = runPicker({ bin })
    assert.equal(result.status, 0, result.stderr)
    const port = Number(result.stdout)
    assert.ok(port >= 3100 && port < 3200, `printed ${result.stdout}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('app-port.sh skips a port that something already listens on (another checkout app)', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'app-port-'))
  const held = await listen(0)
  try {
    const bin = fakeDocker(dir)
    const start = held.port
    // Hold start, so the picker must move on to the next port. A listener on start+1 would also be skipped; the test assumes it is free.
    const result = runPicker({ bin, env: { APP_PORT_START: String(start) } })
    assert.equal(result.status, 0, result.stderr)
    assert.equal(result.stdout, `${start + 1}\n`)
  } finally {
    await held.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('app-port.sh exits non-zero with a message naming nc when nc is not on PATH', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'app-port-'))
  try {
    const bin = fakeDocker(dir)
    const result = runPicker({ bin, withNc: false })
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /\bnc\b/)
    assert.equal(result.stdout, '')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
