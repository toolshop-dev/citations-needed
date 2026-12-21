import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const read = (file) => readFileSync(path.join(root, file), 'utf8')
const scratchBefore = new Set(readdirSync(tmpdir()))
const NODE = process.execPath
const BUCKET = 'citations-test-bucket'
const REGION = 'fr-par'
const DATABASE_URL = 'postgres://postgres:zz-pg-pass@db:5432/citations_needed'
const SCW_ACCESS_KEY = 'zz-scw-access-value'
const SCW_SECRET_KEY = 'zz-scw-secret-value'
const SECRETS = ['zz-pg-pass', SCW_ACCESS_KEY, SCW_SECRET_KEY]

// Fake tools are Node scripts. Each appends {tool, argv, aws env} to the log, then behaves as the test needs:
// pg_dump writes a fake dump to stdout; aws copies to and from a folder that stands in for the bucket;
// s3api list-objects-v2 prints FAKE_LIST_FILE; psql reports FAKE_TABLE_COUNT for the table check.
// FAKE_FAIL=<tool> makes that tool exit 1.
const FAKE_BODY = `
const fs = require('node:fs')
const path = require('node:path')
const tool = process.env.FAKE_TOOL
const argv = process.argv.slice(2)
const aws = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith('AWS_')))
fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ tool, argv, aws }) + '\\n')
const fail = () => process.env.FAKE_FAIL === tool
if (fail()) { process.stderr.write(tool + ' failed\\n'); process.exit(1) }
if (tool === 'pg_dump') { process.stdout.write('FAKE-DUMP\\n') }
if (tool === 'psql') {
  const sql = argv.join(' ')
  if (sql.includes('information_schema')) process.stdout.write((process.env.FAKE_TABLE_COUNT ?? '1') + '\\n')
}
if (tool === 'aws') {
  const cmd = argv.join(' ')
  if (cmd.includes(' s3api list-objects-v2')) {
    if (process.env.FAKE_LIST_FILE) process.stdout.write(fs.readFileSync(process.env.FAKE_LIST_FILE, 'utf8'))
  } else if (argv.includes('cp')) {
    const src = argv[argv.length - 2]
    const dst = argv[argv.length - 1]
    const bucketPath = (u) => path.join(process.env.FAKE_BUCKET_DIR, u.slice('s3://'.length))
    if (dst.startsWith('s3://')) {
      fs.mkdirSync(path.dirname(bucketPath(dst)), { recursive: true })
      fs.copyFileSync(src, bucketPath(dst))
    } else {
      fs.copyFileSync(bucketPath(src), dst)
    }
  }
}
`

// A scratch directory with bin/ (the fakes), a bucket folder, a log and a temp folder for the script.
function fixture({ tableCount, listing } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'backup-test-'))
  const bin = path.join(dir, 'bin')
  const tmp = path.join(dir, 'tmp')
  const bucketDir = path.join(dir, 'bucket')
  mkdirSync(bin)
  mkdirSync(tmp)
  mkdirSync(bucketDir)
  for (const tool of ['pg_dump', 'pg_restore', 'psql', 'aws', 'sleep']) {
    const file = path.join(bin, tool)
    writeFileSync(file, `#!${NODE}\nprocess.env.FAKE_TOOL = ${JSON.stringify(tool)}\n${FAKE_BODY}`)
    chmodSync(file, 0o755)
  }
  const listFile = path.join(dir, 'listing.txt')
  writeFileSync(listFile, listing ?? '')
  return { dir, bin, tmp, bucketDir, log: path.join(dir, 'log.jsonl'), listFile, tableCount }
}

const logOf = (fx) => (existsSync(fx.log) ? readFileSync(fx.log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
const callsOf = (fx, tool) => logOf(fx).filter((c) => c.tool === tool)

const goodEnv = () => ({
  DATABASE_URL,
  BACKUP_BUCKET: BUCKET,
  BACKUP_REGION: REGION,
  SCW_ACCESS_KEY,
  SCW_SECRET_KEY,
})

// restore.sh uses only the server part of DATABASE_URL, so the live database name in it is fine.
const restoreEnv = () => ({ ...goodEnv(), DATABASE_URL: 'postgres://postgres:zz-pg-pass@db:5432/citations_staging' })

// Runs a script with only the fakes and the given variables; PATH puts the fakes first.
function run(script, fx, env = goodEnv(), args = []) {
  return spawnSync('/bin/sh', [path.join(root, 'backup', script), ...args], {
    encoding: 'utf8',
    env: {
      PATH: `${fx.bin}:${process.env.PATH}`,
      TMPDIR: fx.tmp,
      FAKE_LOG: fx.log,
      FAKE_BUCKET_DIR: fx.bucketDir,
      FAKE_LIST_FILE: fx.listFile,
      FAKE_TABLE_COUNT: fx.tableCount ?? '1',
      ...env,
    },
  })
}

const withFixture = (options, body) => {
  const fx = fixture(options)
  try {
    body(fx)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
}

const isoDaysAgo = (days) => new Date(Date.now() - days * 86400 * 1000).toISOString().replace('.000Z', '+00:00')

test('backup/Dockerfile is postgres:17-alpine with aws-cli, and copies the three scripts in with execute bits', () => {
  const text = read('backup/Dockerfile')
  assert.match(text, /^FROM postgres:17-alpine$/m)
  assert.match(text, /apk add --no-cache aws-cli/)
  assert.match(text, /COPY .*backup\.sh.*restore\.sh.*nightly\.sh.*\/usr\/local\/bin\//)
  assert.match(text, /chmod \+x .*\/usr\/local\/bin\/backup\.sh/)
  assert.match(text, /chmod \+x .*nightly\.sh/)
})

test('the backup scripts are POSIX sh with set -eu and parse under sh -n', () => {
  for (const script of ['backup.sh', 'restore.sh', 'nightly.sh']) {
    const file = path.join(root, 'backup', script)
    assert.match(read(`backup/${script}`), /^#!\/bin\/sh$/m, script)
    assert.match(read(`backup/${script}`), /^set -eu$/m, script)
    assert.equal(spawnSync('/bin/sh', ['-n', file], { encoding: 'utf8' }).status, 0, script)
  }
})

test('backup.sh writes a custom-format dump and uploads it to backups/ at the Scaleway endpoint', () => {
  withFixture({}, (fx) => {
    const result = run('backup.sh', fx)
    assert.equal(result.status, 0, result.stderr)
    const [dump] = callsOf(fx, 'pg_dump')
    assert.deepEqual(dump.argv, ['--format=custom', '--compress=9', '--no-owner', DATABASE_URL])
    const [upload] = callsOf(fx, 'aws')
    assert.deepEqual(upload.argv.slice(0, 3), ['--endpoint-url', `https://s3.${REGION}.scw.cloud`, 's3'])
    const dest = upload.argv[upload.argv.length - 1]
    assert.match(dest, new RegExp(`^s3://${BUCKET}/backups/citations-needed-\\d{8}T\\d{6}Z\\.dump$`))
    assert.equal(readFileSync(path.join(fx.bucketDir, BUCKET, dest.slice(`s3://${BUCKET}/`.length)), 'utf8'), 'FAKE-DUMP\n')
  })
})

test('backup.sh passes the Scaleway keys to aws as AWS_* and the region as AWS_DEFAULT_REGION', () => {
  withFixture({}, (fx) => {
    assert.equal(run('backup.sh', fx).status, 0)
    const [upload] = callsOf(fx, 'aws')
    assert.equal(upload.aws.AWS_ACCESS_KEY_ID, SCW_ACCESS_KEY)
    assert.equal(upload.aws.AWS_SECRET_ACCESS_KEY, SCW_SECRET_KEY)
    assert.equal(upload.aws.AWS_DEFAULT_REGION, REGION)
  })
})

test('backup.sh deletes only objects under backups/ older than BACKUP_RETENTION_DAYS, and keeps newer ones', () => {
  const listing = [
    `backups/citations-needed-old.dump\t${isoDaysAgo(40)}`,
    `backups/citations-needed-new.dump\t${isoDaysAgo(2)}`,
    `other/keep-me.dump\t${isoDaysAgo(400)}`,
    '',
  ].join('\n')
  withFixture({ listing }, (fx) => {
    const result = run('backup.sh', fx, { ...goodEnv(), BACKUP_RETENTION_DAYS: '30' })
    assert.equal(result.status, 0, result.stderr)
    const deletes = callsOf(fx, 'aws').filter((c) => c.argv.includes('delete-object'))
    assert.equal(deletes.length, 1, JSON.stringify(deletes))
    assert.ok(deletes[0].argv.includes('backups/citations-needed-old.dump'), JSON.stringify(deletes[0].argv))
  })
})

test('backup.sh keeps 29-day-old dumps and deletes 31-day-old dumps when BACKUP_RETENTION_DAYS is unset (default 30)', () => {
  const listing = [`backups/citations-needed-29.dump\t${isoDaysAgo(29)}`, `backups/citations-needed-31.dump\t${isoDaysAgo(31)}`, ''].join('\n')
  withFixture({ listing }, (fx) => {
    assert.equal(run('backup.sh', fx).status, 0)
    const deleted = callsOf(fx, 'aws').filter((c) => c.argv.includes('delete-object')).map((c) => c.argv[c.argv.indexOf('--key') + 1])
    assert.deepEqual(deleted, ['backups/citations-needed-31.dump'])
  })
})

test('backup.sh exits non-zero, names each missing required variable, and runs no tool', () => {
  for (const name of ['DATABASE_URL', 'BACKUP_BUCKET', 'BACKUP_REGION', 'SCW_ACCESS_KEY', 'SCW_SECRET_KEY']) {
    withFixture({}, (fx) => {
      const env = goodEnv()
      delete env[name]
      const result = run('backup.sh', fx, env)
      assert.notEqual(result.status, 0, name)
      assert.match(result.stderr, new RegExp(name), name)
      assert.equal(logOf(fx).length, 0, `${name}: no tool may run`)
    })
  }
})

test('backup.sh never prints a secret value, on success or on failure', () => {
  withFixture({}, (fx) => {
    const ok = run('backup.sh', fx)
    assert.equal(ok.status, 0, ok.stderr)
    const failing = run('backup.sh', fx, { ...goodEnv(), FAKE_FAIL: 'aws' })
    for (const result of [ok, failing]) {
      for (const secret of SECRETS) assert.equal(`${result.stdout}${result.stderr}`.includes(secret), false, 'a secret was printed')
    }
    const missing = run('backup.sh', fx, { ...goodEnv(), BACKUP_BUCKET: '' })
    for (const secret of SECRETS) assert.equal(`${missing.stdout}${missing.stderr}`.includes(secret), false, 'a secret was printed')
  })
})

test('backup.sh removes its temp dump even when the upload fails, and exits non-zero', () => {
  withFixture({}, (fx) => {
    const result = run('backup.sh', fx, { ...goodEnv(), FAKE_FAIL: 'aws' })
    assert.notEqual(result.status, 0)
    assert.equal(callsOf(fx, 'pg_dump').length, 1, 'the dump must have run before the upload failed')
    assert.deepEqual(readdirSync(fx.tmp), [], 'temp files left behind')
  })
})

test('restore.sh downloads the key, restores with --no-owner into citations_restore_check, checks, and drops the scratch database last', () => {
  withFixture({}, (fx) => {
    const key = 'backups/citations-needed-20261210T030000Z.dump'
    const seed = path.join(fx.bucketDir, BUCKET, key)
    mkdirSync(path.dirname(seed), { recursive: true })
    writeFileSync(seed, 'FAKE-DUMP\n')
    const result = run('restore.sh', fx, restoreEnv(), [key])
    assert.equal(result.status, 0, result.stderr)
    const log = logOf(fx)
    const download = log.find((c) => c.tool === 'aws')
    assert.ok(download.argv.includes(`s3://${BUCKET}/${key}`), JSON.stringify(download.argv))
    const restore = callsOf(fx, 'pg_restore')
    assert.equal(restore.length, 1)
    assert.ok(restore[0].argv.includes('--no-owner'))
    assert.ok(restore[0].argv.includes('postgres://postgres:zz-pg-pass@db:5432/citations_restore_check'), JSON.stringify(restore[0].argv))
    const psql = callsOf(fx, 'psql')
    assert.match(psql[0].argv.join(' '), /CREATE DATABASE citations_restore_check/)
    assert.ok(psql.some((c) => c.argv.join(' ').includes("information_schema.tables WHERE table_schema = 'public'")), 'table check')
    assert.match(psql[psql.length - 1].argv.join(' '), /DROP DATABASE IF EXISTS citations_restore_check/)
    assert.deepEqual(readdirSync(fx.tmp), [], 'temp dump left behind')
  })
})

test('restore.sh drops the scratch database and exits non-zero when the table check fails', () => {
  withFixture({ tableCount: '0' }, (fx) => {
    const key = 'backups/citations-needed-x.dump'
    mkdirSync(path.join(fx.bucketDir, BUCKET, 'backups'), { recursive: true })
    writeFileSync(path.join(fx.bucketDir, BUCKET, key), 'FAKE-DUMP\n')
    const result = run('restore.sh', fx, restoreEnv(), [key])
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /no tables/)
    const psql = callsOf(fx, 'psql')
    assert.match(psql[psql.length - 1].argv.join(' '), /DROP DATABASE IF EXISTS citations_restore_check/)
  })
})

test('restore.sh refuses to run when DATABASE_URL names citations_restore_check, before it touches any database', () => {
  withFixture({}, (fx) => {
    const env = { ...goodEnv(), DATABASE_URL: 'postgres://postgres:zz-pg-pass@db:5432/citations_restore_check' }
    const result = run('restore.sh', fx, env, ['backups/citations-needed-x.dump'])
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /citations_restore_check/)
    assert.equal(logOf(fx).length, 0, 'no tool may run')
  })
})

test('restore.sh runs with DATABASE_URL naming the live database, because it restores into the scratch database on the same server', () => {
  withFixture({}, (fx) => {
    const key = 'backups/citations-needed-20261221T030000Z.dump'
    mkdirSync(path.join(fx.bucketDir, BUCKET, 'backups'), { recursive: true })
    writeFileSync(path.join(fx.bucketDir, BUCKET, key), 'FAKE-DUMP\n')
    const env = { ...goodEnv(), DATABASE_URL: 'postgres://postgres:zz-pg-pass@db:5432/citations_needed' }
    const result = run('restore.sh', fx, env, [key])
    assert.equal(result.status, 0, result.stderr)
    const restore = callsOf(fx, 'pg_restore')
    assert.ok(restore[0].argv.includes('postgres://postgres:zz-pg-pass@db:5432/citations_restore_check'), JSON.stringify(restore[0].argv))
    const psql = callsOf(fx, 'psql')
    assert.ok(psql.every((c) => !c.argv.join(' ').includes('DROP DATABASE IF EXISTS citations_needed')), 'the live database is never dropped')
  })
})

test('restore.sh refuses when POSTGRES_DB is the scratch database name, and runs no tool', () => {
  withFixture({}, (fx) => {
    const env = { ...goodEnv(), POSTGRES_DB: 'citations_restore_check', DATABASE_URL: 'postgres://postgres:zz-pg-pass@db:5432/citations_needed' }
    const result = run('restore.sh', fx, env, ['backups/citations-needed-x.dump'])
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /POSTGRES_DB is citations_restore_check/)
    assert.equal(logOf(fx).length, 0, 'no tool may run')
  })
})

test('restore.sh refuses a DATABASE_URL with any query string, including percent-encoded dbname, and runs no tool', () => {
  const urls = [
    'postgres://postgres:zz-pg-pass@db:5432/citations_staging?dbn%61me=citations_restore_check',
    'postgres://postgres:zz-pg-pass@db:5432/citations_staging?dbname=citations_restore_check',
    'postgres://postgres:zz-pg-pass@db:5432/citations_needed?DBName=citations_staging',
    'postgres://postgres:zz-pg-pass@db:5432/citations_staging?sslmode=disable',
  ]
  for (const url of urls) {
    withFixture({}, (fx) => {
      const result = run('restore.sh', fx, { ...goodEnv(), DATABASE_URL: url }, ['backups/citations-needed-x.dump'])
      assert.notEqual(result.status, 0, url)
      assert.match(result.stderr, /DATABASE_URL has a query string; restore\.sh takes only a URL with a database path/, url)
      assert.equal(logOf(fx).length, 0, `${url}: no tool may run`)
      assert.doesNotMatch(`${result.stdout}${result.stderr}`, /zz-pg-pass|sslmode|citations_restore_check|dbn%61me/)
    })
  }
})

test('restore.sh refuses a DATABASE_URL with no database name, with or without a trailing slash, and runs no tool', () => {
  for (const url of ['postgres://postgres:zz-pg-pass@db:5432/', 'postgres://postgres:zz-pg-pass@db:5432']) {
    withFixture({}, (fx) => {
      const result = run('restore.sh', fx, { ...goodEnv(), DATABASE_URL: url }, ['backups/citations-needed-x.dump'])
      assert.notEqual(result.status, 0, url)
      assert.match(result.stderr, /has no database name/, url)
      assert.equal(logOf(fx).length, 0, `${url}: no tool may run`)
    })
  }
})

test('restore.sh requires exactly one key argument', () => {
  withFixture({}, (fx) => {
    const result = run('restore.sh', fx, goodEnv(), [])
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /usage: restore\.sh <key>/)
    assert.equal(logOf(fx).length, 0)
  })
})

test('restore.sh names a missing required variable and never prints a secret', () => {
  withFixture({}, (fx) => {
    const env = { ...goodEnv(), SCW_SECRET_KEY: '' }
    const result = run('restore.sh', fx, env, ['backups/citations-needed-x.dump'])
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /SCW_SECRET_KEY/)
    for (const secret of SECRETS) assert.equal(`${result.stdout}${result.stderr}`.includes(secret), false)
  })
})

test('nightly.sh sleeps until 03:00 UTC, runs backup.sh each night, and keeps looping after a failed backup', () => {
  withFixture({}, (fx) => {
    const counter = path.join(fx.dir, 'count')
    const fakeBackup = path.join(fx.dir, 'fake-backup.sh')
    writeFileSync(
      fakeBackup,
      `#!/bin/sh\nn=$(cat "${counter}" 2>/dev/null || echo 0)\nn=$((n + 1))\necho $n > "${counter}"\n[ "$n" -eq 1 ] && exit 3\nexit 0\n`,
    )
    chmodSync(fakeBackup, 0o755)
    const start = Math.floor(Date.now() / 1000)
    const result = run('nightly.sh', fx, { ...goodEnv(), BACKUP_SCRIPT: fakeBackup, NIGHTLY_CYCLES: '2' })
    const elapsed = Math.floor(Date.now() / 1000) - start
    assert.equal(result.status, 0, result.stderr)
    assert.equal(readFileSync(counter, 'utf8').trim(), '2', 'backup.sh must run again after a failure')
    const sleeps = callsOf(fx, 'sleep')
    assert.equal(sleeps.length, 2)
    for (const call of sleeps) {
      const wait = Number(call.argv[0])
      assert.ok(Number.isInteger(wait) && wait >= 0 && wait < 86400, `wait ${call.argv[0]}`)
      const landing = (start + wait) % 86400
      // The script reads the clock after the test's start, so it wakes a few seconds before 03:00 at most.
      assert.ok(landing >= 10800 - elapsed - 1 && landing <= 10800 + 1, `wakes at ${landing}s after UTC midnight, not 03:00`)
    }
    assert.match(`${result.stdout}${result.stderr}`, /backup failed \(exit 3\)/)
    assert.match(result.stdout, /backup ok/)
  })
})

test('the scratch directories these tests create are removed', () => {
  const leaked = readdirSync(tmpdir()).filter((name) => /^backup-test-/.test(name) && !scratchBefore.has(name))
  assert.deepEqual(leaked, [])
})
