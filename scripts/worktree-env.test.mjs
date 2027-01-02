import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { composeProjectName, envValue, parseEnv, testKeyValue } from './worktree-env.mjs'

const root = path.resolve(import.meta.dirname, '..')

// The main checkout's .env for these tests. Every value is a placeholder. The zz-sentinel values are the ones the tests
// check never reach any output. The decoys are keys a worktree must never get.
const MAIN_ENV = [
  '# placeholder main checkout',
  'POSTGRES_PASSWORD=zz-main-postgres-password',
  'WORKOS_CLIENT_ID=zz-sentinel-client-id',
  'WORKOS_API_KEY=sk_test_zz-sentinel-api-key',
  'APP_ORIGIN=http://localhost:5173',
  'WORKOS_COOKIE_PASSWORD=zz-main-cookie-password-that-is-long-enough-0123',
  'SEED_WORKOS_USER_ID=zz-sentinel-seed',
  'OPENALEX_MAILTO=zz-sentinel-mailto',
  'ANTHROPIC_API_KEY=zz-sentinel-anthropic',
  'PIPELINE_PLAN_MODEL=provider:model',
  'SCW_ACCESS_KEY=zz-sentinel-scw-access',
  'SCW_SECRET_KEY=zz-sentinel-scw-secret',
  'BACKUP_BUCKET=zz-sentinel-bucket',
  'BACKUP_RETENTION_DAYS=30',
  'SITE_ADDRESS=zz-sentinel-site.example.invalid',
  'APP_IMAGE=zz-sentinel-image',
  'APP_BUILD_SHA=zz-sentinel-sha',
  'DATABASE_URL=postgres://zz-sentinel-db',
  '',
].join('\n')

const EXPECTED_KEYS = ['OPENALEX_MAILTO', 'POSTGRES_PASSWORD', 'SEED_WORKOS_USER_ID', 'WORKOS_API_KEY', 'WORKOS_CLIENT_ID', 'WORKOS_COOKIE_PASSWORD']
const SENTINELS = [
  'zz-sentinel-client-id',
  'zz-sentinel-api-key',
  'zz-sentinel-seed',
  'zz-sentinel-mailto',
  'zz-sentinel-anthropic',
  'zz-sentinel-scw-secret',
  'zz-sentinel-bucket',
  'zz-sentinel-image',
]

function git(cwd, args) {
  const r = spawnSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args], { cwd, encoding: 'utf8' })
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`)
  return r.stdout
}

// Writes a fake docker to bin. `volume ls` prints the volumes, or exits 1 when fails is set. `ps` prints one working_dir
// label per container, in the order given (an empty line for a container with no label), or exits 1 when psFails is set.
// Every call is logged.
function writeFakeDocker(bin, log, { volumes, fails, containers = [], psFails = false }) {
  const list = volumes.map((name) => `${name}\n`).join('')
  const labelLines = containers.map(({ dir }) => `  printf '%s\\n' '${dir ?? ''}'`).join('\n')
  writeFileSync(
    path.join(bin, 'docker'),
    [
      '#!/bin/sh',
      `echo "$*" >> '${log}'`,
      fails ? 'exit 1' : '',
      `if [ "$1" = volume ] && [ "$2" = ls ]; then printf '%s' '${list}'; exit 0; fi`,
      'if [ "$1" = ps ]; then',
      psFails ? '  exit 1' : '',
      labelLines,
      '  exit 0',
      'fi',
      'exit 1',
      '',
    ].join('\n'),
    { mode: 0o755 },
  )
}

// Runs fn with a scratch main checkout that holds the real .gitignore and the script, and with mainEnv as its .env when it
// is given. fn gets helpers: addWorktree(name) makes a worktree of the main checkout, and run(dir, options) runs the script
// there with a fake docker. The scratch directory is removed afterwards.
function withScratch({ mainEnv } = {}, fn) {
  const base = mkdtempSync(path.join(tmpdir(), 'worktree-env-'))
  try {
    const main = path.join(base, 'main')
    mkdirSync(path.join(main, 'scripts'), { recursive: true })
    copyFileSync(path.join(root, '.gitignore'), path.join(main, '.gitignore'))
    copyFileSync(path.join(root, 'scripts', 'worktree-env.mjs'), path.join(main, 'scripts', 'worktree-env.mjs'))
    git(main, ['init', '-q'])
    git(main, ['add', '-A'])
    git(main, ['commit', '-qm', 'scratch'])
    if (mainEnv !== undefined) writeFileSync(path.join(main, '.env'), mainEnv)

    const bin = path.join(base, 'bin')
    mkdirSync(bin)
    const log = path.join(base, 'docker.log')
    const addWorktree = (name) => {
      const dir = path.join(base, name)
      git(main, ['worktree', 'add', '-q', dir, '-b', `scratch-${name}`])
      return dir
    }
    const run = (dir, { volumes = [], dockerFails = false, containers = [], psFails = false } = {}) => {
      writeFakeDocker(bin, log, { volumes, fails: dockerFails, containers, psFails })
      return spawnSync(process.execPath, [path.join(dir, 'scripts', 'worktree-env.mjs'), '--create'], {
        cwd: dir,
        encoding: 'utf8',
        env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` },
      })
    }
    return fn({ base, main, log, addWorktree, run })
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
}

const readEnv = (dir) => readFileSync(path.join(dir, '.env'), 'utf8')
const keysOf = (dir) => [...parseEnv(readEnv(dir)).keys()].sort()
const output = (run) => `${run.stdout}${run.stderr}`

test('a worktree with no .env gets exactly the two generated keys and the allowlisted keys the main checkout sets', () => {
  withScratch({ mainEnv: MAIN_ENV }, (s) => {
    const wt = s.addWorktree('wt-envtest')
    const run = s.run(wt)
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(keysOf(wt), EXPECTED_KEYS)
  })
})

test('the copied values are the main checkout\'s, exactly as written there', () => {
  withScratch({ mainEnv: MAIN_ENV }, (s) => {
    const wt = s.addWorktree('wt-envtest')
    assert.equal(s.run(wt).status, 0)
    const made = parseEnv(readEnv(wt))
    const main = parseEnv(readFileSync(path.join(s.main, '.env'), 'utf8'))
    for (const key of ['WORKOS_CLIENT_ID', 'WORKOS_API_KEY', 'SEED_WORKOS_USER_ID', 'OPENALEX_MAILTO']) {
      assert.equal(made.get(key), main.get(key), key)
    }
  })
})

test('no key outside the allowlist reaches a worktree: model, backup, Scaleway, production, image and origin keys stay in the main checkout', () => {
  withScratch({ mainEnv: MAIN_ENV }, (s) => {
    const wt = s.addWorktree('wt-envtest')
    assert.equal(s.run(wt).status, 0)
    const made = keysOf(wt)
    for (const decoy of [
      'ANTHROPIC_API_KEY',
      'PIPELINE_PLAN_MODEL',
      'SCW_ACCESS_KEY',
      'SCW_SECRET_KEY',
      'BACKUP_BUCKET',
      'BACKUP_RETENTION_DAYS',
      'SITE_ADDRESS',
      'APP_IMAGE',
      'APP_BUILD_SHA',
      'APP_ORIGIN',
      'DATABASE_URL',
    ]) {
      assert.ok(!made.includes(decoy), `${decoy} must not be copied`)
    }
    assert.ok(!readEnv(wt).includes('zz-sentinel-anthropic'), 'a decoy value must not be written either')
  })
})

test('an optional key that is absent, empty or commented out in the main checkout is left out of the worktree', () => {
  const mainEnv = ['WORKOS_CLIENT_ID=zz-sentinel-client-id', 'WORKOS_API_KEY=sk_test_zz-sentinel-api-key', 'SEED_WORKOS_USER_ID=', '# OPENALEX_MAILTO=zz-sentinel-mailto', ''].join('\n')
  withScratch({ mainEnv }, (s) => {
    const wt = s.addWorktree('wt-envtest')
    assert.equal(s.run(wt).status, 0)
    assert.deepEqual(keysOf(wt), ['POSTGRES_PASSWORD', 'WORKOS_API_KEY', 'WORKOS_CLIENT_ID', 'WORKOS_COOKIE_PASSWORD'])
  })
})

test('the generated passwords fit the Tiltfile rules, and two worktrees never get the same ones', () => {
  withScratch({ mainEnv: MAIN_ENV }, (s) => {
    const first = s.addWorktree('wt-envtest-a')
    const second = s.addWorktree('wt-envtest-b')
    assert.equal(s.run(first).status, 0)
    assert.equal(s.run(second).status, 0)
    const a = parseEnv(readEnv(first))
    const b = parseEnv(readEnv(second))
    for (const env of [a, b]) {
      assert.match(env.get('POSTGRES_PASSWORD'), /^[A-Za-z0-9._~-]+$/, 'POSTGRES_PASSWORD uses only the Tiltfile safe set')
      assert.ok(env.get('POSTGRES_PASSWORD').length >= 16)
      assert.ok(env.get('WORKOS_COOKIE_PASSWORD').length >= 32, 'WORKOS_COOKIE_PASSWORD is at least 32 characters')
    }
    assert.notEqual(a.get('POSTGRES_PASSWORD'), b.get('POSTGRES_PASSWORD'))
    assert.notEqual(a.get('WORKOS_COOKIE_PASSWORD'), b.get('WORKOS_COOKIE_PASSWORD'))
  })
})

test('the new .env is mode 600, git ignores it, and no temporary file is left beside it', () => {
  withScratch({ mainEnv: MAIN_ENV }, (s) => {
    const wt = s.addWorktree('wt-envtest')
    assert.equal(s.run(wt).status, 0)
    assert.equal(statSync(path.join(wt, '.env')).mode & 0o777, 0o600)
    assert.equal(spawnSync('git', ['check-ignore', '-q', '.env'], { cwd: wt }).status, 0, '.env is git-ignored')
    assert.deepEqual(readdirSync(wt).filter((name) => name.startsWith('.env.new.')), [])
    assert.equal(git(wt, ['status', '--porcelain']).includes('.env'), false, '.env does not show in git status')
  })
})

test('an existing .env is left exactly as it is, and the main checkout is not read for it', () => {
  withScratch({ mainEnv: undefined }, (s) => {
    const wt = s.addWorktree('wt-envtest')
    writeFileSync(path.join(wt, '.env'), 'KEEP_ME=1\nWORKOS_API_KEY=typed-by-hand\n')
    const run = s.run(wt)
    assert.equal(run.status, 0, run.stderr)
    assert.equal(run.stdout, '', 'nothing is reported when nothing is made')
    assert.equal(readEnv(wt), 'KEEP_ME=1\nWORKOS_API_KEY=typed-by-hand\n')
  })
  withScratch({ mainEnv: MAIN_ENV }, (s) => {
    const wt = s.addWorktree('wt-envtest')
    writeFileSync(path.join(wt, '.env'), 'KEEP_ME=1\n')
    assert.equal(s.run(wt).status, 0)
    assert.equal(readEnv(wt), 'KEEP_ME=1\n', 'a main .env does not change an existing worktree .env')
  })
})

test('a worktree with no .env and a main checkout with no .env fails, names the keys, and creates nothing', () => {
  withScratch({ mainEnv: undefined }, (s) => {
    const wt = s.addWorktree('wt-envtest')
    const run = s.run(wt)
    assert.equal(run.status, 1)
    assert.match(run.stderr, /WORKOS_CLIENT_ID or WORKOS_API_KEY/)
    assert.equal(existsSync(path.join(wt, '.env')), false)
    assert.deepEqual(readdirSync(wt).filter((name) => name.startsWith('.env.new.')), [])
  })
})

test('a main .env that does not set a WorkOS key fails and names only that key', () => {
  const mainEnv = MAIN_ENV.replace(/^WORKOS_API_KEY=.*$/m, '')
  withScratch({ mainEnv }, (s) => {
    const wt = s.addWorktree('wt-envtest')
    const run = s.run(wt)
    assert.equal(run.status, 1)
    assert.match(run.stderr, /does not set WORKOS_API_KEY/)
    assert.doesNotMatch(run.stderr, /WORKOS_CLIENT_ID/, 'a key that is set is not named')
    assert.equal(existsSync(path.join(wt, '.env')), false)
  })
})

test('an empty WorkOS value in the main .env counts as missing, quoted or not', () => {
  for (const line of ['WORKOS_CLIENT_ID=', 'WORKOS_CLIENT_ID=""', "WORKOS_CLIENT_ID= # set me"]) {
    const mainEnv = MAIN_ENV.replace(/^WORKOS_CLIENT_ID=.*$/m, line)
    withScratch({ mainEnv }, (s) => {
      const wt = s.addWorktree('wt-envtest')
      const run = s.run(wt)
      assert.equal(run.status, 1, line)
      assert.match(run.stderr, /does not set WORKOS_CLIENT_ID/, line)
      assert.equal(existsSync(path.join(wt, '.env')), false, line)
    })
  }
})

// Lines a main checkout's .env can hold for WORKOS_API_KEY when it is a test key. Each must be read as Compose reads it, and
// the worktree gets the key alone, on its own line.
const TEST_KEY = 'sk_test_zz-sentinel-test-key'
const TEST_KEY_LINES = [
  `WORKOS_API_KEY=${TEST_KEY}`,
  `WORKOS_API_KEY="${TEST_KEY}"`,
  `WORKOS_API_KEY='${TEST_KEY}'`,
  `export WORKOS_API_KEY=${TEST_KEY}`,
  `export WORKOS_API_KEY="${TEST_KEY}"`,
  `WORKOS_API_KEY=${TEST_KEY} # the test key`,
  `WORKOS_API_KEY="${TEST_KEY}" # the test key`,
  `WORKOS_API_KEY="${TEST_KEY}"#no-space-comment`,
  `WORKOS_API_KEY=   ${TEST_KEY}   `,
  `WORKOS_API_KEY = ${TEST_KEY}`,
  `WORKOS_API_KEY=sk_live_zz-sentinel-earlier-body\nWORKOS_API_KEY=${TEST_KEY}`,
  `WORKOS_API_KEY="${TEST_KEY}" sk_live_zz-sentinel-trailing-body`,
  `WORKOS_API_KEY=${TEST_KEY} # sk_live_zz-sentinel-comment-body`,
]

test('a test key is accepted in every form Compose reads, and the worktree gets that value alone on its own line', () => {
  for (const line of TEST_KEY_LINES) {
    const mainEnv = MAIN_ENV.replace(/^WORKOS_API_KEY=.*$/m, line)
    withScratch({ mainEnv }, (s) => {
      const wt = s.addWorktree('wt-envtest')
      const run = s.run(wt)
      assert.equal(run.status, 0, `${line}\n${run.stderr}`)
      assert.ok(readEnv(wt).split('\n').includes(`WORKOS_API_KEY=${TEST_KEY}`), `the key is written alone for: ${line}`)
      assert.equal(readEnv(wt).includes('sk_live'), false, `no live text comes with the key for: ${line}`)
      assert.equal(readEnv(wt).includes('zz-sentinel-comment-body'), false, `no comment text comes with the key for: ${line}`)
    })
  }
})

// Values that are not test keys, or that cannot be read with certainty. The body is a distinct sentinel, so a test can show
// that no part of the value reaches any output. A null body means the value has none to check.
const REFUSED_KEY_LINES = [
  ['a live key', 'WORKOS_API_KEY=sk_live_zz-sentinel-live-body', 'zz-sentinel-live-body'],
  ['a quoted live key', 'WORKOS_API_KEY="sk_live_zz-sentinel-quoted-body"', 'zz-sentinel-quoted-body'],
  ['a live key last, after a test key', `WORKOS_API_KEY=${TEST_KEY}\nWORKOS_API_KEY=sk_live_zz-sentinel-last-body`, 'zz-sentinel-last-body'],
  ['sk_ alone', 'WORKOS_API_KEY=sk_zz-sentinel-short-body', 'zz-sentinel-short-body'],
  ['sk_test with no underscore after it', 'WORKOS_API_KEY=sk_testzz-sentinel-joined-body', 'zz-sentinel-joined-body'],
  ['a different word after sk_test_', 'WORKOS_API_KEY=sk_testing_zz-sentinel-testing-body', 'zz-sentinel-testing-body'],
  ['an upper-case prefix', 'WORKOS_API_KEY=SK_TEST_zz-sentinel-upper-body', 'zz-sentinel-upper-body'],
  ['no prefix at all', 'WORKOS_API_KEY=zz-sentinel-no-prefix-body', 'zz-sentinel-no-prefix-body'],
  ['the prefix and nothing after it', 'WORKOS_API_KEY=sk_test_', null],
  ['a space inside the value', 'WORKOS_API_KEY=sk_test_zz-sentinel-space sk_live_zz-sentinel-space-body', 'zz-sentinel-space-body'],
  ['a tab before the comment', `WORKOS_API_KEY=${TEST_KEY}\t# sk_live_zz-sentinel-tab-body`, 'zz-sentinel-tab-body'],
  ['an unclosed quote', 'WORKOS_API_KEY="sk_test_zz-sentinel-unclosed-body', 'zz-sentinel-unclosed-body'],
  ['a dollar sign, which Compose interpolates', 'WORKOS_API_KEY=sk_test_zz$sentinel-dollar-body', 'sentinel-dollar-body'],
  ['an escaped quote', 'WORKOS_API_KEY="sk_test_zz-sentinel-escape-body\\"x"', 'zz-sentinel-escape-body'],
  ['a quote inside a bare value', 'WORKOS_API_KEY=sk_test_zz-sentinel-quote-body"junk', 'zz-sentinel-quote-body'],
  ['a hash with no space before it', 'WORKOS_API_KEY=sk_test_zz-sentinel-hash-body#sk_live_x', 'zz-sentinel-hash-body'],
]

test('a WorkOS key that is not a test key, or cannot be read with certainty, stops the run: nothing is copied, no file is left, and no part of the value is printed', () => {
  for (const [label, line, body] of REFUSED_KEY_LINES) {
    const mainEnv = MAIN_ENV.replace(/^WORKOS_API_KEY=.*$/m, line)
    withScratch({ mainEnv }, (s) => {
      const wt = s.addWorktree('wt-envtest')
      const run = s.run(wt)
      assert.equal(run.status, 1, label)
      assert.match(run.stderr, /WORKOS_API_KEY in the main checkout's \.env is not a test key, so it was not copied/, label)
      assert.match(run.stderr, /Only test keys are copied into worktrees, so a production key cannot reach them/, label)
      assert.match(run.stderr, /write this worktree's \.env yourself/, label)
      assert.equal(existsSync(path.join(wt, '.env')), false, `${label}: no .env is left`)
      assert.deepEqual(readdirSync(wt).filter((name) => name.startsWith('.env.new.')), [], `${label}: no temporary file is left`)
      assert.equal(output(run).includes('sk_live'), false, `${label}: a live prefix reached the output`)
      if (body !== null) assert.equal(output(run).includes(body), false, `${label}: part of the value reached the output`)
    })
  }
})

test('an existing worktree .env is not checked: a live key in the main checkout leaves it alone and stops nothing', () => {
  const mainEnv = MAIN_ENV.replace(/^WORKOS_API_KEY=.*$/m, 'WORKOS_API_KEY=sk_live_zz-sentinel-live-body')
  withScratch({ mainEnv }, (s) => {
    const wt = s.addWorktree('wt-envtest')
    writeFileSync(path.join(wt, '.env'), 'KEEP_ME=1\n')
    const run = s.run(wt)
    assert.equal(run.status, 0, run.stderr)
    assert.equal(readEnv(wt), 'KEEP_ME=1\n')
  })
})

test('testKeyValue reads a key the way Compose does, and returns null when the reading is not certain', () => {
  assert.equal(testKeyValue('sk_test_a1'), 'sk_test_a1')
  assert.equal(testKeyValue(' "sk_test_a1" '), 'sk_test_a1')
  assert.equal(testKeyValue("'sk_test_a1' # c"), 'sk_test_a1')
  assert.equal(testKeyValue('sk_test_a1 # c'), 'sk_test_a1')
  assert.equal(testKeyValue('"sk_test_a1"sk_live_b'), 'sk_test_a1', 'Compose ignores text after the closing quote')
  assert.equal(testKeyValue(undefined), null)
  assert.equal(testKeyValue('sk_live_a1'), null)
  assert.equal(testKeyValue('"sk_test_a1'), null)
  assert.equal(testKeyValue('sk_test_a1 sk_live_b'), null)
  assert.equal(testKeyValue('sk_test_a$b'), null)
  assert.equal(testKeyValue('"sk_test_a1\\"x"'), null)
  assert.equal(testKeyValue('sk_test_'), null)
})

test('the script refuses the main checkout and makes no .env there', () => {
  withScratch({ mainEnv: undefined }, (s) => {
    const run = s.run(s.main)
    assert.equal(run.status, 1)
    assert.match(run.stderr, /worktree only/)
    assert.equal(existsSync(path.join(s.main, '.env')), false)
  })
})

test('a pgdata volume left by an earlier .env stops the run, names the volume, and creates nothing', () => {
  withScratch({ mainEnv: MAIN_ENV }, (s) => {
    const wt = s.addWorktree('wt-envtest')
    // This worktree made the project's only container, so the removal commands are given.
    const run = s.run(wt, { volumes: ['wt-envtest_pgdata'], containers: [{ dir: realpathSync(wt) }] })
    assert.equal(run.status, 1)
    assert.match(run.stderr, /wt-envtest_pgdata/)
    assert.match(run.stderr, /Nothing was created or changed/)
    // The containers go first, because docker refuses a volume that any container uses, even a stopped one. Neither command needs .env.
    assert.match(run.stderr, /docker ps -aq --filter label=com\.docker\.compose\.project=wt-envtest \| xargs -r docker rm -f, then docker volume rm wt-envtest_pgdata\./)
    assert.match(run.stderr, /Neither command needs \.env/)
    assert.equal(existsSync(path.join(wt, '.env')), false)
    const calls = readFileSync(s.log, 'utf8')
    assert.match(calls, /volume ls -q --filter label=com\.docker\.compose\.project=wt-envtest --filter label=com\.docker\.compose\.volume=pgdata/)
    // The owners are read from the project's containers and from the containers that mount the volume.
    assert.match(calls, /ps -a --filter label=com\.docker\.compose\.project=wt-envtest --format/)
    assert.match(calls, /ps -a --filter volume=wt-envtest_pgdata --format/)
  })
})

// Two checkouts whose directories share a name share a project, and so a volume. The refusal gives the removal commands only
// when this worktree made every container on the volume; otherwise they would also remove another checkout's containers
// and data. REMOVAL matches either command.
const REMOVAL = /xargs -r docker rm -f|docker volume rm/

test('a volume whose containers were made from another checkout is not offered for removal: the refusal names that checkout and gives no command', () => {
  withScratch({ mainEnv: MAIN_ENV }, (s) => {
    const wt = s.addWorktree('wt-envtest')
    const run = s.run(wt, { volumes: ['wt-envtest_pgdata'], containers: [{ dir: '/elsewhere/wt-envtest' }] })
    assert.equal(run.status, 1)
    assert.match(run.stderr, /made from another checkout, in \/elsewhere\/wt-envtest, so the volume is not this worktree's/)
    assert.doesNotMatch(run.stderr, REMOVAL, 'no removal command is given')
    assert.equal(existsSync(path.join(wt, '.env')), false)
  })
})

test('a volume with one container from this worktree and one from another checkout is not offered for removal', () => {
  withScratch({ mainEnv: MAIN_ENV }, (s) => {
    const wt = s.addWorktree('wt-envtest')
    const containers = [{ dir: realpathSync(wt) }, { dir: '/elsewhere/wt-envtest' }]
    const run = s.run(wt, { volumes: ['wt-envtest_pgdata'], containers })
    assert.equal(run.status, 1)
    assert.match(run.stderr, /\/elsewhere\/wt-envtest/)
    assert.doesNotMatch(run.stderr, REMOVAL, 'no removal command is given')
  })
})

test('a volume with a container that has no checkout label is not offered for removal', () => {
  withScratch({ mainEnv: MAIN_ENV }, (s) => {
    const wt = s.addWorktree('wt-envtest')
    const run = s.run(wt, { volumes: ['wt-envtest_pgdata'], containers: [{ dir: undefined }] })
    assert.equal(run.status, 1)
    assert.match(run.stderr, /has no checkout label, so the checkout that made the volume is unknown/)
    assert.doesNotMatch(run.stderr, REMOVAL, 'no removal command is given')
  })
})

test('a volume with no container shows no owner, so it is not offered for removal', () => {
  withScratch({ mainEnv: MAIN_ENV }, (s) => {
    const wt = s.addWorktree('wt-envtest')
    const run = s.run(wt, { volumes: ['wt-envtest_pgdata'], containers: [] })
    assert.equal(run.status, 1)
    assert.match(run.stderr, /No container shows which checkout made this volume/)
    assert.doesNotMatch(run.stderr, REMOVAL, 'no removal command is given')
  })
})

test('a listing of containers that fails stops the run, offers no removal, and creates no .env', () => {
  withScratch({ mainEnv: MAIN_ENV }, (s) => {
    const wt = s.addWorktree('wt-envtest')
    const run = s.run(wt, { volumes: ['wt-envtest_pgdata'], containers: [{ dir: realpathSync(wt) }], psFails: true })
    assert.equal(run.status, 1)
    assert.match(run.stderr, /containers could not be listed, so it cannot tell which checkout the database volume belongs to/)
    assert.doesNotMatch(run.stderr, REMOVAL, 'no removal command is given')
    assert.equal(existsSync(path.join(wt, '.env')), false)
  })
})

test('a docker that cannot list volumes stops the run, and no .env is made without that check', () => {
  withScratch({ mainEnv: MAIN_ENV }, (s) => {
    const wt = s.addWorktree('wt-envtest')
    const run = s.run(wt, { dockerFails: true })
    assert.equal(run.status, 1)
    assert.match(run.stderr, /Docker volumes could not be listed/)
    assert.equal(existsSync(path.join(wt, '.env')), false)
  })
})

test('no secret value is printed, on success or on either refusal', () => {
  withScratch({ mainEnv: MAIN_ENV }, (s) => {
    const wt = s.addWorktree('wt-envtest')
    const success = s.run(wt)
    assert.equal(success.status, 0, success.stderr)
    const generated = parseEnv(readEnv(wt))
    const secrets = [...SENTINELS, generated.get('POSTGRES_PASSWORD'), generated.get('WORKOS_COOKIE_PASSWORD')]
    for (const secret of secrets) assert.ok(!output(success).includes(secret), 'a value must not appear in the success output')
    assert.match(success.stdout, /WORKOS_CLIENT_ID/, 'the output names keys')

    const other = s.addWorktree('wt-envtest-two')
    const volumeStop = s.run(other, { volumes: ['wt-envtest-two_pgdata'] })
    assert.equal(volumeStop.status, 1)
    for (const secret of SENTINELS) assert.ok(!output(volumeStop).includes(secret), 'no value in the volume refusal')
  })
  const mainWithoutKey = MAIN_ENV.replace(/^WORKOS_API_KEY=.*$/m, '')
  withScratch({ mainEnv: mainWithoutKey }, (s) => {
    const wt = s.addWorktree('wt-envtest')
    const missing = s.run(wt)
    assert.equal(missing.status, 1)
    for (const secret of SENTINELS) assert.ok(!output(missing).includes(secret), 'no value in the missing-key refusal')
  })
})

test('envValue reads a value the way the Tiltfile does: quotes, inline comments and a missing value', () => {
  assert.equal(envValue('"abc"'), 'abc')
  assert.equal(envValue("'a b'"), 'a b')
  assert.equal(envValue('abc # note'), 'abc')
  assert.equal(envValue(' # set me'), '', 'a value that is only a comment is empty')
  assert.equal(envValue('""'), '')
  assert.equal(envValue('   '), '')
})

test('parseEnv skips comments and blank lines, accepts export, keeps = inside a value, and lets the last line win', () => {
  const env = parseEnv('# note\n\nexport A=1\nB=x=y\nA=2\nC = spaced \n')
  assert.equal(env.get('A'), '2')
  assert.equal(env.get('B'), 'x=y')
  assert.equal(envValue(env.get('C')), 'spaced')
  assert.equal(env.has('note'), false)
})

test('composeProjectName keeps only [a-z0-9_-], lowercases, and drops leading _ and -, as Compose does', () => {
  assert.equal(composeProjectName('Wt.Abc_1'), 'wtabc_1')
  assert.equal(composeProjectName('-_Abc'), 'abc')
  assert.equal(composeProjectName('citations-needed-23'), 'citations-needed-23')
  assert.equal(composeProjectName('.x'), 'x')
})

test('the script prints its usage and exits 2 without --create', () => {
  withScratch({ mainEnv: MAIN_ENV }, (s) => {
    const wt = s.addWorktree('wt-envtest')
    const run = spawnSync(process.execPath, [path.join(wt, 'scripts', 'worktree-env.mjs')], { cwd: wt, encoding: 'utf8' })
    assert.equal(run.status, 2)
    assert.match(run.stderr, /usage: node scripts\/worktree-env\.mjs --create/)
  })
})
