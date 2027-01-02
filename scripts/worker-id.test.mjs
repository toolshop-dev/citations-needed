import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'

const root = path.resolve(import.meta.dirname, '..')
const scriptSource = path.join(root, 'scripts', 'worker-id.sh')
const GENERATED = /^w[A-Z0-9]{10}$/
const execFileAsync = promisify(execFile)

// Runs git in cwd and returns its stdout. A failure stops the test with git's message.
function git(cwd, args) {
  const r = spawnSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args], { cwd, encoding: 'utf8' })
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`)
  return r.stdout
}

// A scratch main checkout with the script committed, so every worktree made from it has the script too.
function scratchRepo() {
  const base = mkdtempSync(path.join(tmpdir(), 'worker-id-'))
  const main = path.join(base, 'main')
  mkdirSync(path.join(main, 'scripts'), { recursive: true })
  copyFileSync(scriptSource, path.join(main, 'scripts', 'worker-id.sh'))
  chmodSync(path.join(main, 'scripts', 'worker-id.sh'), 0o755)
  git(main, ['init', '-q'])
  git(main, ['add', '-A'])
  git(main, ['commit', '-qm', 'scratch'])
  return { base, main }
}

// Runs fn with a scratch repo and removes it afterwards, also when fn throws or returns a promise that rejects.
async function withScratch(fn) {
  const repo = scratchRepo()
  try {
    return await fn(repo)
  } finally {
    rmSync(repo.base, { recursive: true, force: true })
  }
}

function worktree({ base, main }, name) {
  const dir = path.join(base, name)
  git(main, ['worktree', 'add', '-q', '-b', `scratch-${name}`, dir])
  return dir
}

// The environment a run gets: the caller's PATH and HOME, without HERDR_WORKSPACE_ID unless the test sets it.
function envFor(extra = {}) {
  const env = { PATH: process.env.PATH, HOME: process.env.HOME }
  return { ...env, ...extra }
}

function run(dir, args = [], extra = {}) {
  const r = spawnSync(path.join(dir, 'scripts', 'worker-id.sh'), args, { cwd: dir, env: envFor(extra), encoding: 'utf8' })
  return { status: r.status, stdout: r.stdout, stderr: r.stderr }
}

async function runAsync(dir, args = []) {
  try {
    const { stdout, stderr } = await execFileAsync(path.join(dir, 'scripts', 'worker-id.sh'), args, { cwd: dir, env: envFor() })
    return { status: 0, stdout, stderr }
  } catch (error) {
    return { status: error.code, stdout: error.stdout, stderr: error.stderr }
  }
}

// Names in the worktree that the ID code could leave behind: the file itself and any temporary file.
function idFiles(dir) {
  return readdirSync(dir).filter((name) => name.startsWith('.worker-id'))
}

test('the main checkout has no ID: print and --create both refuse, with or without HERDR_WORKSPACE_ID, and write nothing', () =>
  withScratch(({ main }) => {
    for (const [args, extra] of [[[], {}], [['--create'], {}], [['--create'], { HERDR_WORKSPACE_ID: 'wP' }]]) {
      const r = run(main, args, extra)
      assert.equal(r.status, 1, r.stderr)
      assert.equal(r.stdout, '')
      assert.match(r.stderr, /the main checkout has no worker ID/)
    }
    assert.deepEqual(idFiles(main), [])
  }))

test('print mode never creates an ID, and says how to make one', () =>
  withScratch((repo) => {
    const wt = worktree(repo, 'print-only')
    const r = run(wt, [])
    assert.equal(r.status, 1)
    assert.equal(r.stdout, '')
    assert.match(r.stderr, /this worktree has no worker ID yet/)
    assert.deepEqual(idFiles(wt), [])
  }))

test('--create makes a generated ID once, and every later run prints the same one', () =>
  withScratch((repo) => {
    const wt = worktree(repo, 'persist')
    const created = run(wt, ['--create'])
    assert.equal(created.status, 0, created.stderr)
    assert.match(created.stdout, /^w[A-Z0-9]{10}\n$/)
    const id = created.stdout.trim()
    assert.equal(readFileSync(path.join(wt, '.worker-id'), 'utf8'), `${id}\n`)

    const printed = run(wt, [])
    const createdAgain = run(wt, ['--create'])
    assert.equal(printed.stdout, `${id}\n`)
    assert.equal(createdAgain.stdout, `${id}\n`)
    // Each run is a new process with no shell state, so this is persistence across shells and restarts.
    assert.deepEqual(idFiles(wt), ['.worker-id'])
    assert.equal(readFileSync(path.join(wt, '.worker-id'), 'utf8'), `${id}\n`)
  }))

test('each worktree gets its own ID: 15 worktrees give 15 different generated IDs, none of them herdr-short', () =>
  withScratch((repo) => {
    const ids = []
    for (let i = 0; i < 15; i += 1) {
      const wt = worktree(repo, `many-${i}`)
      const r = run(wt, ['--create'])
      assert.equal(r.status, 0, r.stderr)
      ids.push(r.stdout.trim())
    }
    for (const id of ids) {
      assert.match(id, GENERATED)
      // herdr's IDs are short (w0, w1, wP, w1v): a generated ID has ten characters after the w, so it cannot equal one.
      assert.doesNotMatch(id, /^w[A-Z0-9]{1,4}$/)
    }
    assert.equal(new Set(ids).size, 15)
  }))

test('ten processes that race to create the ID all print the same ID, and leave one file', async () =>
  withScratch(async (repo) => {
    // Several rounds, so a race that a single round would miss still has chances to show.
    for (let round = 0; round < 3; round += 1) {
      const wt = worktree(repo, `race-${round}`)
      const results = await Promise.all(Array.from({ length: 10 }, () => runAsync(wt, ['--create'])))
      for (const r of results) {
        assert.equal(r.status, 0, r.stderr)
      }
      const ids = new Set(results.map((r) => r.stdout))
      assert.equal(ids.size, 1, `round ${round} printed ${[...ids].join(' ')}`)
      const [only] = ids
      assert.equal(only, readFileSync(path.join(wt, '.worker-id'), 'utf8'))
      assert.deepEqual(idFiles(wt), ['.worker-id'])
    }
  }))

test('a file that does not hold a valid ID is refused by both modes, and is never overwritten', () =>
  withScratch((repo) => {
    const bad = {
      empty: '',
      lowercase: 'wabcdefghij\n',
      tooShort: 'wABCDEFGH\n',
      tooLong: 'wABCDEFGHIJK\n',
      noLeadingW: 'XABCDEFGHIJ\n',
      space: 'wABCD EFGHI\n',
      dash: 'wABCDEFG-IJ\n',
      twoLines: 'wABCDEFGHIJ\nwKLMNOPQRS\n',
      shellText: 'wABCDEFGH$(touch injected)\n',
      herdrShort: 'wP\n',
    }
    for (const [name, content] of Object.entries(bad)) {
      const wt = worktree(repo, `bad-${name}`)
      writeFileSync(path.join(wt, '.worker-id'), content)
      const printed = run(wt, [])
      assert.equal(printed.status, 1, `${name}: ${printed.stdout}`)
      assert.equal(printed.stdout, '', name)
      assert.match(printed.stderr, /does not hold a worker ID/, name)
      const created = run(wt, ['--create'])
      assert.equal(created.status, 1, `${name}: ${created.stdout}`)
      assert.equal(created.stdout, '', name)
      assert.equal(readFileSync(path.join(wt, '.worker-id'), 'utf8'), content, `${name} was overwritten`)
      assert.equal(existsSync(path.join(wt, 'injected')), false, `${name} ran its text as a command`)
      assert.deepEqual(idFiles(wt), ['.worker-id'], name)
    }
  }))

test('a .worker-id directory is refused, not followed', () =>
  withScratch((repo) => {
    const wt = worktree(repo, 'dir-id')
    mkdirSync(path.join(wt, '.worker-id'))
    const r = run(wt, ['--create'])
    assert.equal(r.status, 1)
    assert.equal(r.stdout, '')
    assert.match(r.stderr, /does not hold a worker ID/)
  }))

test('a hand-written file that holds a valid ID is accepted, with or without a final newline', () =>
  withScratch((repo) => {
    const wt = worktree(repo, 'hand-written')
    writeFileSync(path.join(wt, '.worker-id'), 'wABCDEFGHIJ')
    assert.equal(run(wt, []).stdout, 'wABCDEFGHIJ\n')
    writeFileSync(path.join(wt, '.worker-id'), 'wABCDEFGHIJ\n')
    assert.equal(run(wt, ['--create']).stdout, 'wABCDEFGHIJ\n')
  }))

test('HERDR_WORKSPACE_ID wins when set: it is printed as given, and no file is created', () =>
  withScratch((repo) => {
    const wt = worktree(repo, 'herdr')
    for (const id of ['wP', 'w1', 'wW', 'w0', 'wV1']) {
      const r = run(wt, ['--create'], { HERDR_WORKSPACE_ID: id })
      assert.equal(r.status, 0, r.stderr)
      assert.equal(r.stdout, `${id}\n`)
    }
    assert.deepEqual(idFiles(wt), [])
  }))

test('HERDR_WORKSPACE_ID beats a stored ID, so herdr behaves as it does without this change', () =>
  withScratch((repo) => {
    const wt = worktree(repo, 'herdr-over-file')
    const stored = run(wt, ['--create']).stdout.trim()
    assert.equal(run(wt, [], { HERDR_WORKSPACE_ID: 'wP' }).stdout, 'wP\n')
    assert.equal(run(wt, [], {}).stdout, `${stored}\n`)
  }))

test('an empty HERDR_WORKSPACE_ID counts as unset, as it does in the Tiltfile', () =>
  withScratch((repo) => {
    const wt = worktree(repo, 'empty-herdr')
    const r = run(wt, ['--create'], { HERDR_WORKSPACE_ID: '' })
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout.trim(), GENERATED)
    assert.deepEqual(idFiles(wt), ['.worker-id'])
  }))

test('an invalid HERDR_WORKSPACE_ID is refused by both modes, and no file is created', () =>
  withScratch((repo) => {
    const wt = worktree(repo, 'bad-herdr')
    for (const bad of ['WP', 'wp', 'w', 'w-x', 'w P', 'w$P', 'w"P', "w'P", '123', 'w\nP']) {
      for (const args of [[], ['--create']]) {
        const r = run(wt, args, { HERDR_WORKSPACE_ID: bad })
        assert.equal(r.status, 1, JSON.stringify(bad))
        assert.equal(r.stdout, '', JSON.stringify(bad))
        assert.match(r.stderr, /HERDR_WORKSPACE_ID must start with a lowercase w, then uppercase letters or digits/)
      }
    }
    assert.deepEqual(idFiles(wt), [])
  }))

test('bad usage exits 2 and writes nothing', () =>
  withScratch((repo) => {
    const wt = worktree(repo, 'usage')
    assert.equal(run(wt, ['--bogus']).status, 2)
    assert.equal(run(wt, ['--create', 'extra']).status, 2)
    assert.deepEqual(idFiles(wt), [])
  }))

test('the repository .gitignore ignores .worker-id and the temporary files beside it', () => {
  // git check-ignore -q takes one path only, so each name is checked on its own.
  for (const name of ['.worker-id', '.worker-id.AbC123']) {
    const r = spawnSync('git', ['check-ignore', '-q', name], { cwd: root, encoding: 'utf8' })
    assert.equal(r.status, 0, `${name} must be ignored: ${r.stderr}`)
  }
})
