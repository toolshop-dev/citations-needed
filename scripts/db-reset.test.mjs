import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')

// The script runs against a scratch main checkout (a git repo holding the files it needs) or a worktree of it,
// with a fake docker first on PATH. The fake docker appends its arguments to a log, one call per line. It exits 1
// for a call whose arguments contain failMatch, and 0 for every other call. It answers the read-only calls the
// script makes from fixtures: the compose project name, the volumes that match the project's pgdata label, and the
// checkout directory each container that mounts a volume was created from. `containers` is a list of [volume,
// checkoutDir]; the dir `$ROOT` stands for this checkout's root. Before the destructive `down -v` the fake records
// whether the main checkout's request file still exists, so a test can check that the request is removed first.
// `request`, when set, runs `--request` on the main checkout with those fixtures first, so the run that follows
// finds a recorded request. Only the calls of that run are reported.
// The scratch directory is removed before the function returns.
function runReset({
  worktree = true,
  failMatch = '',
  project = 'main',
  volumes = [],
  containers = [],
  psFails = false,
  lsFails = false,
  request = null,
  args = [],
} = {}) {
  const base = mkdtempSync(path.join(tmpdir(), 'db-reset-'))
  try {
    const main = path.join(base, 'main')
    mkdirSync(path.join(main, 'scripts'), { recursive: true })
    copyFileSync(path.join(root, 'scripts/db-reset.sh'), path.join(main, 'scripts/db-reset.sh'))
    copyFileSync(path.join(root, 'compose.yaml'), path.join(main, 'compose.yaml'))
    const git = (cwd, gitArgs) => {
      const r = spawnSync('git', gitArgs, { cwd, encoding: 'utf8' })
      assert.equal(r.status, 0, `git ${gitArgs.join(' ')}: ${r.stderr}`)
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
    const projectFile = path.join(base, 'project')
    const volumesFile = path.join(base, 'volumes')
    const containersFile = path.join(base, 'containers.tsv')
    const downState = path.join(base, 'down-state')
    // The request file is in the main checkout's git directory, where the script writes it.
    const requestFile = path.join(main, '.git', 'db-reset-request')
    const writeFakeDocker = (fx) => {
      writeFileSync(projectFile, fx.project)
      writeFileSync(volumesFile, fx.volumes.map((v) => `${v}\n`).join(''))
      writeFileSync(containersFile, fx.containers.map(([v, d]) => `${v}\t${d === '$ROOT' ? dir : d}\n`).join(''))
      writeFileSync(
        path.join(bin, 'docker'),
        [
          '#!/bin/sh',
          `echo "$*" >> '${log}'`,
          'case "$*" in',
          `  "compose -f compose.yaml config --format json") printf '{"name": "%s"}\\n' "$(cat '${projectFile}')"; exit 0 ;;`,
          `  "volume ls "*) ${fx.lsFails ? 'exit 1' : `cat '${volumesFile}'; exit 0`} ;;`,
          `  "ps -a --filter volume="*) ${fx.psFails ? 'exit 1; ' : ''}v=$(echo "$*" | sed 's/^ps -a --filter volume=\\([^ ]*\\).*/\\1/'); awk -F'\\t' -v v="$v" '$1==v {print $2}' '${containersFile}'; exit 0 ;;`,
          `  "compose -f compose.yaml down -v") if [ -e '${requestFile}' ]; then echo present > '${downState}'; else echo absent > '${downState}'; fi ;;`,
          'esac',
          `case "$*" in *"${fx.failMatch}"*) [ -n "${fx.failMatch}" ] && exit 1 ;; esac`,
          'exit 0',
          '',
        ].join('\n'),
        { mode: 0o755 },
      )
    }

    const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` }
    const script = path.join(dir, 'scripts/db-reset.sh')
    const run = (scriptArgs) => spawnSync('/bin/sh', [script, ...scriptArgs], { cwd: dir, env, encoding: 'utf8' })

    if (request) {
      writeFakeDocker({ project: 'main', volumes: [], containers: [], psFails: false, failMatch: '', ...request })
      const setup = run(['--request'])
      assert.equal(setup.status, 0, `--request setup failed: ${setup.stderr}`)
      rmSync(log, { force: true })
    }
    writeFakeDocker({ project, volumes, containers, psFails, lsFails, failMatch })
    const result = run(args)
    const calls = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : []
    return {
      status: result.status,
      stdout: result.stdout,
      stderr: result.stderr,
      calls,
      dir,
      main,
      requestAfter: existsSync(requestFile) ? readFileSync(requestFile, 'utf8') : null,
      requestAtDown: existsSync(downState) ? readFileSync(downState, 'utf8').trim() : null,
    }
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
}

// The read-only calls the script makes before any destructive step, for the default project 'main' with no volume.
const guardCalls = [
  'compose -f compose.yaml config --format json',
  'volume ls -q --filter label=com.docker.compose.project=main --filter label=com.docker.compose.volume=pgdata',
]

const expectedCalls = [
  'compose -f compose.yaml down -v',
  'compose -f compose.yaml up -d --wait db',
  'compose -f compose.yaml run --rm migrate',
  'compose -f compose.yaml run --rm --no-deps migrate node dist/db/seed.js',
]

const ownerLookup = 'ps -a --filter volume=main_pgdata --format {{.Label "com.docker.compose.project.working_dir"}}'
const isDestructive = (call) => /down -v|up -d|run --rm/.test(call)

test('db-reset.sh in a worktree runs down -v, up db, migrate and seed, in that order, after the guard calls', () => {
  const r = runReset()
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(r.calls, [...guardCalls, ...expectedCalls])
})

test('db-reset.sh stops before the seed when a step fails', () => {
  const r = runReset({ failMatch: 'up -d --wait db' })
  assert.notEqual(r.status, 0, r.stderr)
  assert.deepEqual(r.calls, [...guardCalls, ...expectedCalls.slice(0, 2)])
})

test('db-reset.sh stops before the seed when migrate fails', () => {
  const r = runReset({ failMatch: 'run --rm migrate' })
  assert.notEqual(r.status, 0, r.stderr)
  assert.ok(!r.calls.some((c) => c.includes('seed.js')), r.calls.join('\n'))
})

test('db-reset.sh on the main checkout without a request refuses before any docker call, names the checkout, and says to trigger db-reset-request', () => {
  const r = runReset({ worktree: false })
  assert.equal(r.status, 1, r.stderr)
  assert.match(r.stderr, /main checkout/)
  assert.match(r.stderr, /db-reset-request/)
  assert.ok(r.stderr.includes(r.dir), r.stderr)
  assert.deepEqual(r.calls, [])
})

test('db-reset.sh --request on the main checkout prints the checkout and each pgdata volume, records them, and runs no destructive step', () => {
  const r = runReset({
    worktree: false,
    args: ['--request'],
    volumes: ['main_pgdata'],
    containers: [['main_pgdata', '$ROOT']],
  })
  assert.equal(r.status, 0, r.stderr)
  assert.ok(r.stdout.includes(r.dir), r.stdout)
  assert.match(r.stdout, /main_pgdata/)
  assert.ok(r.requestAfter !== null, 'the request file was not written')
  assert.match(r.requestAfter, /main_pgdata/)
  assert.ok(!r.calls.some(isDestructive), r.calls.join('\n'))
})

test('db-reset.sh --request in a worktree refuses, writes no request, and runs no destructive step', () => {
  const r = runReset({ worktree: true, args: ['--request'] })
  assert.equal(r.status, 1, r.stderr)
  assert.match(r.stderr, /main checkout/)
  assert.equal(r.requestAfter, null)
  assert.ok(!r.calls.some(isDestructive), r.calls.join('\n'))
})

test('db-reset.sh on the main checkout with a matching request runs down -v, up db, migrate and seed in order, and removes the request before down -v', () => {
  const volumes = ['main_pgdata']
  const containers = [['main_pgdata', '$ROOT']]
  const r = runReset({ worktree: false, volumes, containers, request: { volumes, containers } })
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(r.calls, [...guardCalls, ownerLookup, ...expectedCalls])
  assert.equal(r.requestAtDown, 'absent')
  assert.equal(r.requestAfter, null)
})

test('db-reset.sh on the main checkout refuses when the recorded request does not match the volumes now, keeps the request, and runs no destructive step', () => {
  const r = runReset({
    worktree: false,
    volumes: [],
    containers: [],
    request: { volumes: ['main_pgdata'], containers: [['main_pgdata', '$ROOT']] },
  })
  assert.equal(r.status, 1, r.stderr)
  assert.match(r.stderr, /does not match/)
  assert.match(r.stderr, /db-reset-request/)
  assert.notEqual(r.requestAfter, null, 'a mismatched request must be kept')
  assert.ok(!r.calls.some(isDestructive), r.calls.join('\n'))
})

test('db-reset.sh --request on the main checkout refuses when docker volume ls fails, writes no request, and runs no destructive step', () => {
  const r = runReset({ worktree: false, args: ['--request'], volumes: ['main_pgdata'], containers: [['main_pgdata', '$ROOT']], lsFails: true })
  assert.notEqual(r.status, 0, r.stdout)
  assert.match(r.stderr, /could not list/, r.stderr)
  assert.equal(r.requestAfter, null)
  assert.doesNotMatch(r.stdout, /none: there is no pgdata volume/)
  assert.ok(!r.calls.some(isDestructive), r.calls.join('\n'))
})

test('db-reset.sh on the main checkout with a matching request refuses when docker volume ls fails, keeps the request, and runs no destructive step', () => {
  const volumes = ['main_pgdata']
  const containers = [['main_pgdata', '$ROOT']]
  const r = runReset({ worktree: false, volumes, containers, lsFails: true, request: { volumes, containers } })
  assert.notEqual(r.status, 0, r.stdout)
  assert.match(r.stderr, /could not list/, r.stderr)
  assert.notEqual(r.requestAfter, null, 'the request must be kept when the reset refuses')
  assert.ok(!r.calls.some(isDestructive), r.calls.join('\n'))
})

test('db-reset.sh refuses an unknown argument and runs no docker call', () => {
  const r = runReset({ worktree: true, args: ['--bogus'] })
  assert.notEqual(r.status, 0, r.stderr)
  assert.deepEqual(r.calls, [])
})

test('db-reset.sh never removes or prunes volumes and never passes -p', () => {
  const r = runReset({ volumes: ['main_pgdata'], containers: [['main_pgdata', '$ROOT']] })
  for (const call of r.calls) {
    assert.doesNotMatch(call, /volume (rm|prune)|system prune|(^| )-p( |$)/, call)
  }
})

test('db-reset.sh refuses when this project volume was made by another checkout, and runs no destructive step', () => {
  const r = runReset({ volumes: ['main_pgdata'], containers: [['main_pgdata', '/elsewhere/other-checkout']] })
  assert.equal(r.status, 1, r.stderr)
  assert.match(r.stderr, /belongs to another checkout/, r.stderr)
  assert.match(r.stderr, /other-checkout/, r.stderr)
  assert.ok(!r.calls.some(isDestructive), r.calls.join('\n'))
})

test('db-reset.sh refuses when the volume mixes this checkout and another checkout', () => {
  const r = runReset({
    volumes: ['main_pgdata'],
    containers: [
      ['main_pgdata', '$ROOT'],
      ['main_pgdata', '/elsewhere/other-checkout'],
    ],
  })
  assert.equal(r.status, 1, r.stderr)
  assert.ok(!r.calls.some(isDestructive), r.calls.join('\n'))
})

test('db-reset.sh proceeds when this project volume was made by this checkout', () => {
  const r = runReset({ volumes: ['main_pgdata'], containers: [['main_pgdata', '$ROOT']] })
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(r.calls, [...guardCalls, ownerLookup, ...expectedCalls])
})

test('db-reset.sh refuses when a container that mounts the volume has no checkout label, even beside this checkout', () => {
  const r = runReset({
    volumes: ['main_pgdata'],
    containers: [
      ['main_pgdata', '$ROOT'],
      ['main_pgdata', ''],
    ],
  })
  assert.notEqual(r.status, 0, r.stderr)
  assert.match(r.stderr, /unknown|no checkout label/, r.stderr)
  assert.ok(!r.calls.some(isDestructive), r.calls.join('\n'))
})

test('db-reset.sh refuses when the only container that mounts the volume has no checkout label, and calls no destructive step', () => {
  const r = runReset({ volumes: ['main_pgdata'], containers: [['main_pgdata', '']] })
  assert.notEqual(r.status, 0, r.stderr)
  assert.match(r.stderr, /unknown|no checkout label/, r.stderr)
  assert.ok(!r.calls.some(isDestructive), r.calls.join('\n'))
})

test('db-reset.sh refuses when the container label list cannot be read, and calls no destructive step', () => {
  const r = runReset({ volumes: ['main_pgdata'], containers: [['main_pgdata', '$ROOT']], psFails: true })
  assert.equal(r.status, 1, r.stderr)
  assert.match(r.stderr, /could not read/, r.stderr)
  assert.ok(!r.calls.some(isDestructive), r.calls.join('\n'))
})

test('db-reset.sh proceeds when this project has no volume yet', () => {
  const r = runReset({ volumes: [] })
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(r.calls, [...guardCalls, ...expectedCalls])
})

test('db-reset.sh refuses when the volume has no container to show which checkout made it, and says how to proceed', () => {
  const r = runReset({ volumes: ['main_pgdata'], containers: [] })
  assert.equal(r.status, 1, r.stderr)
  assert.match(r.stderr, /up -d db/, r.stderr)
  assert.ok(!r.calls.some(isDestructive), r.calls.join('\n'))
})

test('db-reset.sh refuses when the compose project name cannot be read, and calls no destructive step', () => {
  const r = runReset({ project: '' })
  assert.equal(r.status, 1, r.stderr)
  assert.ok(!r.calls.some(isDestructive), r.calls.join('\n'))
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

test('the README resetting paragraph says what the reset removes and when it refuses', () => {
  const readme = readFileSync(path.join(root, 'README.md'), 'utf8')
  const section = readme.slice(readme.indexOf('### Resetting the database'), readme.indexOf('## Worker worktrees'))
  assert.match(section, /refuses[^.]*another checkout/s)
  assert.match(section, /same directory name[^.]*share/s)
  assert.match(section, /renam/i)
})

test('the README resetting paragraph says that rerunning db-reset recovers a failed reset, and that a failed seed leaves no rows', () => {
  const readme = readFileSync(path.join(root, 'README.md'), 'utf8')
  const section = readme.slice(readme.indexOf('### Resetting the database'), readme.indexOf('## Worker worktrees'))
  assert.match(section, /fails after the volume is removed, rerun `db-reset`/)
  assert.match(section, /in one transaction, so a failed seed leaves no rows/)
})

test('the README seed paragraph says each seeded bookmark has its own run row', () => {
  const readme = readFileSync(path.join(root, 'README.md'), 'utf8')
  const section = readme.slice(readme.indexOf('### Resetting the database'), readme.indexOf('## Worker worktrees'))
  assert.match(section, /Each seeded bookmark has its own run row\./)
})

test('the README resetting section describes the main-checkout request, the confirmation and what it shows', () => {
  const readme = readFileSync(path.join(root, 'README.md'), 'utf8')
  const section = readme.slice(readme.indexOf('### Resetting the database'), readme.indexOf('## Worker worktrees'))
  assert.match(section, /`db-reset-request`/)
  assert.match(section, /confirmation/)
  assert.match(section, /checkout name[^.]*`pgdata` volume/s)
  assert.match(section, /refuses[^.]*db-reset-request/s)
  assert.doesNotMatch(section, /refuses to run and prints a message/)
})
