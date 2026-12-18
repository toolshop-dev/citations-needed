import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')

// The script runs against a scratch main checkout (a git repo holding the files it needs) or a worktree of it,
// with a fake docker first on PATH. The fake docker appends its arguments to a log, one call per line. It exits 1
// for a call whose arguments contain failMatch, and 0 for every other call. The scratch directory is removed.
function runReset({ worktree = true, failMatch = '' } = {}) {
  const base = mkdtempSync(path.join(tmpdir(), 'db-reset-'))
  try {
    const main = path.join(base, 'main')
    mkdirSync(path.join(main, 'scripts'), { recursive: true })
    copyFileSync(path.join(root, 'scripts/db-reset.sh'), path.join(main, 'scripts/db-reset.sh'))
    copyFileSync(path.join(root, 'compose.yaml'), path.join(main, 'compose.yaml'))
    const git = (cwd, args) => {
      const r = spawnSync('git', args, { cwd, encoding: 'utf8' })
      assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`)
    }
    git(main, ['init', '-q'])
    git(main, ['add', '-A'])
    git(main, ['-c', 'user.name=test', '-c', 'user.email=test@example.com', 'commit', '-qm', 'scratch'])
    let dir = main
    if (worktree) {
      dir = path.join(base, 'worker')
      git(main, ['worktree', 'add', '-q', dir, '-b', 'scratch-worker'])
    }

    const bin = path.join(base, 'bin')
    mkdirSync(bin)
    const log = path.join(base, 'docker.log')
    writeFileSync(
      path.join(bin, 'docker'),
      `#!/bin/sh\necho "$*" >> '${log}'\ncase "$*" in *"${failMatch}"*) [ -n "${failMatch}" ] && exit 1 ;; esac\nexit 0\n`,
      { mode: 0o755 },
    )

    const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` }
    const result = spawnSync('/bin/sh', [path.join(dir, 'scripts/db-reset.sh')], { cwd: dir, env, encoding: 'utf8' })
    const calls = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : []
    return { status: result.status, stdout: result.stdout, stderr: result.stderr, calls, dir, main }
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
}

const expectedCalls = [
  'compose -f compose.yaml down -v',
  'compose -f compose.yaml up -d --wait db',
  'compose -f compose.yaml run --rm migrate',
  'compose -f compose.yaml run --rm --no-deps migrate node dist/db/seed.js',
]

test('db-reset.sh in a worktree runs down -v, up db, migrate and seed, in that order, and nothing else', () => {
  const r = runReset()
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(r.calls, expectedCalls)
})

test('db-reset.sh stops before the seed when a step fails', () => {
  const r = runReset({ failMatch: 'up -d --wait db' })
  assert.notEqual(r.status, 0, r.stderr)
  assert.deepEqual(r.calls, expectedCalls.slice(0, 2))
})

test('db-reset.sh stops before the seed when migrate fails', () => {
  const r = runReset({ failMatch: 'run --rm migrate' })
  assert.notEqual(r.status, 0, r.stderr)
  assert.ok(!r.calls.some((c) => c.includes('seed.js')), r.calls.join('\n'))
})

test('db-reset.sh on the main checkout refuses with a message naming the main checkout, and calls no docker', () => {
  const r = runReset({ worktree: false })
  assert.equal(r.status, 1, r.stderr)
  assert.match(r.stderr, /main checkout/)
  assert.deepEqual(r.calls, [])
})

test('db-reset.sh never removes or prunes volumes and never passes -p', () => {
  const r = runReset()
  for (const call of r.calls) {
    assert.doesNotMatch(call, /volume (rm|prune)|system prune|(^| )-p( |$)/, call)
  }
})

test('db-reset.sh is mode 755 in the working tree', () => {
  const mode = statSync(path.join(root, 'scripts/db-reset.sh')).mode & 0o777
  assert.equal(mode.toString(8), '755')
})

test('db-reset.sh is tracked by git as mode 100755', () => {
  const r = spawnSync('git', ['ls-files', '-s', 'scripts/db-reset.sh'], { cwd: root, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /^100755 /)
})
