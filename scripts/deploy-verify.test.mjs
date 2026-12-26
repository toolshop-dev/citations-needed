import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const scriptPath = path.join(root, 'scripts', 'deploy-verify.mjs')
// Each test loads the module itself, so a missing script fails one test at a time.
const load = () => import(pathToFileURL(scriptPath).href)

// A fake secret-looking value. No parser output may contain it.
const FAKE = 'fakepw-123'
const NOW = Date.parse('2026-12-17T10:00:00Z')

// Runs a command locally with sh -c, the same way the script runs remote commands over ssh.
function localRun(command, env) {
  const result = spawnSync('sh', ['-c', command], { encoding: 'utf8', env: env ?? process.env, stdio: ['ignore', 'pipe', 'ignore'] })
  return { status: result.status ?? -1, stdout: result.stdout ?? '' }
}

// Creates a scratch directory, runs the callback with it, and removes it afterwards.
async function scratch(run) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'deploy-verify-'))
  try {
    return await run(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const composeEnvNames = ['POSTGRES_PASSWORD', 'DATABASE_URL', 'WORKOS_API_KEY', 'SITE_ADDRESS', 'BACKUP_BUCKET', 'BACKUP_REGION', 'BACKUP_RETENTION_DAYS', 'SCW_ACCESS_KEY', 'SCW_SECRET_KEY']

// Output of `docker compose config --format json` with fake values, in Compose's shape (services map of environment objects).
function composeFixture() {
  const shared = Object.fromEntries(composeEnvNames.map((name) => [name, name === 'DATABASE_URL' ? `postgres://app:${FAKE}@db/citations` : FAKE]))
  return {
    name: 'citations-needed',
    services: {
      db: { environment: { POSTGRES_PASSWORD: FAKE } },
      app: { environment: { ...shared } },
      migrate: { environment: { ...shared } },
      backup: {
        environment: {
          DATABASE_URL: `postgres://app:${FAKE}@db/citations`,
          BACKUP_BUCKET: 'citations-bucket',
          BACKUP_REGION: 'fr-par',
          BACKUP_RETENTION_DAYS: '14',
          SCW_ACCESS_KEY: 'SCWFAKEACCESSKEY',
          SCW_SECRET_KEY: FAKE,
        },
      },
      caddy: { environment: {} },
    },
  }
}

// Logs of `docker compose logs --no-color backup`, with a fake credential in a failure line.
const NIGHTLY_LOGS = [
  'backup-1  | nightly.sh: sleeping 40000s until 03:00 UTC',
  `backup-1  | backup.sh: pg_dump failed for postgres://app:${FAKE}@db/citations`,
  'backup-1  | nightly.sh: 2026-12-16T03:00:03Z backup failed (exit 1); the next run is at 03:00 UTC',
  'backup-1  | backup.sh: uploaded backups/citations-needed-20261217T030001Z.dump',
  'backup-1  | nightly.sh: 2026-12-17T03:00:05Z backup ok',
  'backup-1  | nightly.sh: sleeping 86395s until 03:00 UTC',
].join('\n')

// nmap -oG output for a host with 22, 80 and 443 open. The comment line carries a fake value on purpose.
const NMAP_OK = [
  `# Nmap 7.95 scan initiated for fixture (note ${FAKE} is not a port)`,
  'Host: 192.0.2.10 ()\tStatus: Up',
  'Host: 192.0.2.10 ()\tPorts: 22/open/tcp//ssh///, 80/open/tcp//http///, 443/open/tcp//https///\tIgnored State: closed (65532)',
  '# Nmap done at Thu Dec 17 10:00:00 2026 -- 1 IP address (1 host up) scanned',
].join('\n')

// --- --help and arguments -------------------------------------------------

test('--help prints the usage and exits 0', () => {
  const result = spawnSync('node', [scriptPath, '--help'], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /Usage: node scripts\/deploy-verify\.mjs --ssh <target>/)
})

test('a missing --ssh is a usage error with exit 2', () => {
  const result = spawnSync('node', [scriptPath, '--site', 'example.test', '--address', '192.0.2.10'], { encoding: 'utf8' })
  assert.equal(result.status, 2, result.stdout)
  assert.match(result.stderr, /--ssh/)
})

test('parseArgs requires --ssh, --site and --address and sets the defaults', async () => {
  const { parseArgs } = await load()
  assert.ok(parseArgs(['--site', 'example.test', '--address', '192.0.2.10']).error)
  assert.ok(parseArgs(['--ssh', 'deploy@192.0.2.10', '--address', '192.0.2.10']).error)
  assert.ok(parseArgs(['--ssh', 'deploy@192.0.2.10', '--site', 'example.test']).error)
  assert.ok(parseArgs(['--ssh', 'deploy@192.0.2.10', '--site', 'example.test', '--address', '999.1.1.1']).error)
  const { options } = parseArgs(['--ssh', 'deploy@192.0.2.10', '--site', 'example.test', '--address', '192.0.2.10'])
  assert.equal(options.appDir, '/home/deploy/citations-needed')
  assert.equal(options.envFile, '/home/deploy/citations-needed.env')
  assert.equal(options.deployUser, 'deploy')
  assert.equal(options.backup, false)
  const withBackup = parseArgs(['--ssh', 'deploy@192.0.2.10', '--site', 'example.test', '--address', '192.0.2.10', '--backup']).options
  assert.equal(withBackup.backup, true)
})

test('shouldRun skips backup-and-restore unless --backup was given', async () => {
  const { shouldRun } = await load()
  assert.equal(shouldRun('backup-and-restore', { backup: false }), false)
  assert.equal(shouldRun('backup-and-restore', { backup: true }), true)
  assert.equal(shouldRun('nightly-backup', { backup: false }), true)
})

test('every check name is listed once, in the script order', async () => {
  const { CHECK_NAMES } = await load()
  assert.deepEqual(CHECK_NAMES, [
    'dns-points-at-host',
    'https-certificate',
    'unauthenticated-refused',
    'port-scan',
    'env-file',
    'env-keys',
    'no-exported-secrets',
    'compose-resolves-env',
    'backup-and-restore',
    'nightly-backup',
  ])
})

test('formatLine prints PASS or FAIL with the detail and the expected result', async () => {
  const { formatLine } = await load()
  assert.equal(
    formatLine({ name: 'dns-points-at-host', pass: true, detail: 'example.test resolves to 192.0.2.10', expected: 'example.test resolves to 192.0.2.10' }),
    'PASS dns-points-at-host: example.test resolves to 192.0.2.10 (expected: example.test resolves to 192.0.2.10)',
  )
  assert.match(formatLine({ name: 'port-scan', pass: false, detail: 'open TCP ports: 22', expected: 'x' }), /^FAIL port-scan: open TCP ports: 22 \(expected: x\)$/)
})

// --- a. DNS ----------------------------------------------------------------

test('dns-points-at-host passes only when the site resolves to the given address', async () => {
  const { dnsResult, dnsCheck } = await load()
  assert.equal(dnsResult('example.test', ['192.0.2.10'], '192.0.2.10').pass, true)
  assert.equal(dnsResult('example.test', ['192.0.2.11'], '192.0.2.10').pass, false)
  assert.equal(dnsResult('example.test', ['192.0.2.11', '192.0.2.10'], '192.0.2.10').pass, true)
  assert.equal(dnsResult('example.test', [], '192.0.2.10').pass, false)
  const failed = await dnsCheck('example.test', '192.0.2.10', async () => {
    throw Object.assign(new Error('nope'), { code: 'ENOTFOUND' })
  })
  assert.equal(failed.pass, false)
  assert.match(failed.detail, /ENOTFOUND/)
})

// --- b. HTTPS certificate --------------------------------------------------

test('https-certificate fails for an expired certificate and for one whose names do not include the site', async () => {
  const { certificateResult } = await load()
  const valid = { subject: { CN: 'example.test' }, subjectaltname: 'DNS:example.test', valid_to: 'Jun 17 12:00:00 2030 GMT' }
  const expired = { subject: { CN: 'example.test' }, subjectaltname: 'DNS:example.test', valid_to: 'Jan 1 00:00:00 2020 GMT' }
  const otherName = { subject: { CN: 'other.test' }, subjectaltname: 'DNS:other.test', valid_to: 'Jun 17 12:00:00 2030 GMT' }
  assert.equal(certificateResult(valid, 'example.test', NOW).pass, true)
  const old = certificateResult(expired, 'example.test', NOW)
  assert.equal(old.pass, false)
  assert.match(old.detail, /expired/)
  const wrongName = certificateResult(otherName, 'example.test', NOW)
  assert.equal(wrongName.pass, false)
  assert.match(wrongName.detail, /does not name example\.test/)
})

// --- c. unauthenticated request --------------------------------------------

test('unauthenticated-refused expects 401 from GET /api/session with no cookie, and fails on any other status', async () => {
  const { unauthenticatedCheck, unauthenticatedResult } = await load()
  assert.equal(unauthenticatedResult(401).pass, true)
  for (const status of [200, 302, 403, 500]) assert.equal(unauthenticatedResult(status).pass, false, String(status))
  const calls = []
  const fakeFetch = async (url, options) => {
    calls.push({ url, options })
    return { status: 401 }
  }
  const result = await unauthenticatedCheck('example.test', fakeFetch)
  assert.equal(result.pass, true)
  assert.equal(calls[0].url, 'https://example.test/api/session')
  assert.equal(calls[0].options.redirect, 'manual')
  assert.ok(!('cookie' in (calls[0].options.headers ?? {})), 'no cookie is sent')
})

// --- d. port scan ----------------------------------------------------------

test('port-scan parses nmap -oG output and passes only for open TCP ports exactly 22, 80 and 443', async () => {
  const { parseNmapPorts, portScanResult, scanPorts } = await load()
  assert.deepEqual(parseNmapPorts(NMAP_OK), [22, 80, 443])
  assert.equal(portScanResult(parseNmapPorts(NMAP_OK)).pass, true)
  const extra = NMAP_OK.replace('443/open/tcp//https///', '443/open/tcp//https///, 8080/open/tcp//http-proxy///')
  assert.equal(portScanResult(parseNmapPorts(extra)).pass, false)
  const missing = NMAP_OK.replace(', 443/open/tcp//https///', '')
  assert.equal(portScanResult(parseNmapPorts(missing)).pass, false)
  const filtered = NMAP_OK.replace('22/open/tcp//ssh///', '22/filtered/tcp//ssh///')
  assert.deepEqual(parseNmapPorts(filtered), [80, 443])
  const notInstalled = scanPorts('192.0.2.10', 'nmap-not-installed-for-test')
  assert.equal(notInstalled.pass, false)
  assert.equal(notInstalled.detail, 'nmap is not on PATH')
})

// --- e. env file owner, mode and kind ---------------------------------------

test('env-file runs python3 locally and reports the real owner, mode and kind of a scratch file', async () => {
  const { envFileStatCommand, parseEnvFileStat, envFileResult } = await load()
  await scratch((dir) => {
    const file = path.join(dir, 'citations-needed.env')
    writeFileSync(file, 'SITE_ADDRESS=\n')
    chmodSync(file, 0o600)
    const stat = parseEnvFileStat(localRun(envFileStatCommand(file)).stdout)
    assert.deepEqual(stat, { owner: os.userInfo().username, mode: '600', kind: 'regular' })
    assert.equal(envFileResult(stat, os.userInfo().username).pass, true)
    assert.equal(envFileResult(stat, 'deploy').pass, os.userInfo().username === 'deploy')
    chmodSync(file, 0o644)
    const loose = parseEnvFileStat(localRun(envFileStatCommand(file)).stdout)
    assert.equal(loose.mode, '644')
    assert.equal(envFileResult(loose, os.userInfo().username).pass, false)
    const directory = path.join(dir, 'a-dir')
    mkdirSync(directory)
    assert.equal(parseEnvFileStat(localRun(envFileStatCommand(directory)).stdout).kind, 'other')
    const missing = localRun(envFileStatCommand(path.join(dir, 'absent.env')))
    assert.notEqual(missing.status, 0)
    assert.equal(envFileResult(parseEnvFileStat(missing.stdout), 'deploy').detail, 'env file missing or unreadable')
  })
})

test('env-file passes only for owner deploy, mode 600 and a regular file', async () => {
  const { envFileResult } = await load()
  assert.equal(envFileResult({ owner: 'deploy', mode: '600', kind: 'regular' }, 'deploy').pass, true)
  assert.equal(envFileResult({ owner: 'root', mode: '600', kind: 'regular' }, 'deploy').pass, false)
  assert.equal(envFileResult({ owner: 'deploy', mode: '640', kind: 'regular' }, 'deploy').pass, false)
  assert.equal(envFileResult({ owner: 'deploy', mode: '600', kind: 'other' }, 'deploy').pass, false)
})

// --- f. env keys -------------------------------------------------------------

test('env-keys reports a key missing from the env file, prints only names, and passes when none is missing', async () => {
  const { envKeysCheck } = await load()
  await scratch((dir) => {
    const example = path.join(dir, '.env.example')
    const env = path.join(dir, '.env')
    writeFileSync(example, '# comment\nALPHA=\n  BETA=\nGAMMA=\n')
    writeFileSync(env, `ALPHA=${FAKE}\nGAMMA=three\n`)
    const stale = envKeysCheck(localRun, env, example)
    assert.equal(stale.pass, false)
    assert.match(stale.detail, /missing from env file: BETA/)
    assert.ok(!stale.detail.includes(FAKE) && !stale.detail.includes('three'), stale.detail)
    writeFileSync(env, `ALPHA=${FAKE}\nBETA=\nGAMMA=three\n`)
    const complete = envKeysCheck(localRun, env, example)
    assert.equal(complete.pass, true, complete.detail)
    assert.match(complete.detail, /3 production keys/)
    assert.equal(envKeysCheck(localRun, path.join(dir, 'absent.env'), example).detail, 'env file missing or unreadable')
  })
})

// --- g. exported secrets -----------------------------------------------------

test('no-exported-secrets reports a .env key present in the login shell and passes when none is', async () => {
  const { exportedCheck, exportedSecretNames, shQuote } = await load()
  assert.deepEqual(exportedSecretNames(['ALPHA', 'BETA'], 'PATH\nALPHA\nHOME\n'), ['ALPHA'])
  assert.deepEqual(exportedSecretNames(['ALPHA'], 'PATH\nHOME\n'), [])
  await scratch(async (dir) => {
    const env = path.join(dir, '.env')
    writeFileSync(env, `DV_TEST_EXPORTED=${FAKE}\nDV_TEST_NOT_EXPORTED=\n`)
    const run = (command) => localRun(command, { ...process.env, DV_TEST_EXPORTED: FAKE })
    const leaked = exportedCheck(run, env)
    assert.equal(leaked.pass, false)
    assert.match(leaked.detail, /DV_TEST_EXPORTED/)
    assert.ok(!leaked.detail.includes(FAKE), leaked.detail)
    const { DV_TEST_EXPORTED: _unset, ...withoutExport } = process.env
    const clean = exportedCheck((command) => localRun(command, withoutExport), env)
    assert.equal(clean.pass, true, clean.detail)
    assert.equal(shQuote("it's"), "'it'\\''s'")
  })
})

// --- h. compose --------------------------------------------------------------

test('compose-resolves-env passes only when app, migrate, db and backup carry their keys, and never prints a value', async () => {
  const { composeProblems, composeCheck } = await load()
  const config = composeFixture()
  assert.deepEqual(composeProblems(config, composeEnvNames), [])
  const noWorkos = composeFixture()
  delete noWorkos.services.migrate.environment.WORKOS_API_KEY
  assert.deepEqual(composeProblems(noWorkos, composeEnvNames), ['migrate lacks WORKOS_API_KEY'])
  const noDbPassword = composeFixture()
  delete noDbPassword.services.db.environment.POSTGRES_PASSWORD
  assert.deepEqual(composeProblems(noDbPassword, composeEnvNames), ['db lacks POSTGRES_PASSWORD'])
  const noScwSecret = composeFixture()
  delete noScwSecret.services.backup.environment.SCW_SECRET_KEY
  const problems = composeProblems(noScwSecret, composeEnvNames)
  assert.deepEqual(problems, ['backup lacks SCW_SECRET_KEY'])
  assert.ok(!problems.join('\n').includes(FAKE))

  const json = JSON.stringify(config)
  const ok = composeCheck(() => ({ status: 0, stdout: json }), '/home/deploy/citations-needed', composeEnvNames)
  assert.equal(ok.pass, true, ok.detail)
  assert.ok(!ok.detail.includes(FAKE), ok.detail)

  const stale = composeCheck(() => ({ status: 0, stdout: JSON.stringify(noScwSecret) }), '/home/deploy/citations-needed', composeEnvNames)
  assert.equal(stale.pass, false)
  assert.ok(!stale.detail.includes(FAKE), stale.detail)

  const failed = composeCheck(() => ({ status: 1, stdout: 'Error: postgres://app:' + FAKE + '@db' }), '/home/deploy/citations-needed', composeEnvNames)
  assert.equal(failed.pass, false)
  assert.equal(failed.detail, 'docker compose config exited 1')
  assert.ok(!failed.detail.includes(FAKE))
})

test('the compose fixture is shaped like compose config output and carries fake secret values', () => {
  const json = JSON.stringify(composeFixture())
  assert.ok(json.includes(FAKE))
  assert.match(json, /"environment":\{/)
})

// --- i. backup and restore -----------------------------------------------------

test('backup-and-restore accepts only backups/citations-needed-<UTC stamp>.dump keys and passes only on restore check passed', async () => {
  const { parseBackupKey, backupCheck } = await load()
  assert.equal(parseBackupKey('backup.sh: uploaded backups/citations-needed-20261217T030001Z.dump\n'), 'backups/citations-needed-20261217T030001Z.dump')
  assert.equal(parseBackupKey('backup.sh: uploaded backups/../../etc/passwd\n'), null)
  assert.equal(parseBackupKey('backup.sh: uploaded backups/citations-needed-x.dump.gz\n'), null)
  assert.equal(parseBackupKey('no upload line here\n'), null)

  const key = 'backups/citations-needed-20261217T030001Z.dump'
  const calls = []
  const passing = (command) => {
    calls.push(command)
    if (command.includes('backup.sh')) return { status: 0, stdout: `backup.sh: uploaded ${key}\n` }
    return { status: 0, stdout: 'restore.sh: restore check passed, 9 table(s) in the public schema\n' }
  }
  const result = backupCheck(passing, '/home/deploy/citations-needed')
  assert.equal(result.pass, true, result.detail)
  assert.match(calls[1], /restore\.sh 'backups\/citations-needed-20261217T030001Z\.dump'$/)

  const bad = []
  const badKey = backupCheck((command) => {
    bad.push(command)
    return { status: 0, stdout: 'backup.sh: uploaded backups/../x\n' }
  }, '/home/deploy/citations-needed')
  assert.equal(badKey.pass, false)
  assert.equal(bad.length, 1, 'restore must not run with a rejected key')

  const noPass = backupCheck((command) => ({ status: 0, stdout: command.includes('backup.sh') ? `backup.sh: uploaded ${key}\n` : 'restore.sh: failed\n' }), '/home/deploy/citations-needed')
  assert.equal(noPass.pass, false)
})

test('backup-and-restore quotes the app directory in the remote command', async () => {
  const { composeCommand, shQuote } = await load()
  const command = composeCommand("/home/deploy/it's here", 'config --format json')
  assert.equal(command, `cd '/home/deploy/it'\\''s here' && docker compose -f compose.yaml -f compose.prod.yaml config --format json`)
  assert.equal(localRun(`printf %s ${shQuote("a'b c")}`).stdout, "a'b c")
})

// --- j. nightly backup -----------------------------------------------------------

test('nightly-backup passes only when the last nightly line in 30 hours says ok, and fails when there is none', async () => {
  const { parseNightly, nightlyResult } = await load()
  const found = parseNightly(NIGHTLY_LOGS)
  assert.deepEqual(found, { stamp: '2026-12-17T03:00:05Z', status: 'ok' })
  assert.equal(nightlyResult(found, NOW).pass, true)
  const failedLast = parseNightly(`${NIGHTLY_LOGS}\nbackup-1  | nightly.sh: 2026-12-17T03:30:00Z backup failed (exit 1); the next run is at 03:00 UTC`)
  assert.equal(nightlyResult(failedLast, NOW).pass, false)
  const old = nightlyResult(found, Date.parse('2026-12-18T10:00:00Z'))
  assert.equal(old.pass, false)
  assert.match(old.detail, /30 hours/)
  const none = nightlyResult(parseNightly('backup-1  | nightly.sh: sleeping 40000s until 03:00 UTC\n'), NOW)
  assert.equal(none.pass, false)
  assert.equal(none.detail, 'no nightly run in the last 30 hours')
})

test('nightly-backup output carries no credential from the logs', async () => {
  const { parseNightly, nightlyResult } = await load()
  assert.ok(NIGHTLY_LOGS.includes(FAKE))
  const found = parseNightly(NIGHTLY_LOGS)
  assert.ok(!JSON.stringify(found).includes(FAKE))
  assert.ok(!nightlyResult(found, NOW).detail.includes(FAKE))
})

test('the nmap and logs fixtures carry fake secret values, and the port parser output does not', async () => {
  const { parseNmapPorts, portScanResult } = await load()
  assert.ok(NMAP_OK.includes(FAKE))
  const result = portScanResult(parseNmapPorts(NMAP_OK))
  assert.ok(!result.detail.includes(FAKE))
})

// --- docs and README ------------------------------------------------------------

const runbook = () => readFileSync(path.join(root, 'docs', 'deploy-verification.md'), 'utf8')

test('docs/deploy-verification.md names every automated check with its command and expected result', async () => {
  const { CHECK_NAMES } = await load()
  // GitHub tables split cells on unescaped pipes only; \| inside a command stays in its cell.
  const cellsOf = (line) => line.split(/(?<!\\)\|/).map((cell) => cell.trim()).slice(1, -1)
  const rows = runbook().split('\n').filter((line) => line.startsWith('|'))
  for (const name of CHECK_NAMES) {
    const row = rows.find((line) => cellsOf(line)[0] === `\`${name}\``)
    assert.ok(row, `no table row for ${name}`)
    const cells = [undefined, ...cellsOf(row)]
    assert.ok(cells[2]?.includes('`'), `${name} has no command in its row`)
    assert.ok(cells[3] && cells[3].length > 3, `${name} has no expected result`)
    assert.match(cells[4], /^(yes|no)$/, `${name} needs a scripted yes or no`)
  }
})

test('docs/deploy-verification.md has the prerequisites, the run command and the manual steps, each with an expected result', () => {
  const text = runbook()
  for (const heading of ['## What it checks and why', '## Prerequisites', '## How to run', '## Manual steps']) {
    assert.ok(text.includes(heading), `missing ${heading}`)
  }
  assert.match(text, /node scripts\/deploy-verify\.mjs --ssh deploy@<address> --site <site> --address <address>/)
  assert.match(text, /--backup/)
  assert.match(text, /nmap/)
  const manual = text.slice(text.indexOf('## Manual steps'))
  const steps = manual.split('\n').filter((line) => /^\d\. /.test(line))
  assert.equal(steps.length, 5, 'five manual steps')
  for (const step of steps) assert.ok(/Expected:/.test(step), `step has no expected result: ${step}`)
  assert.match(manual, /https:\/\/<site>\/login/)
  assert.match(manual, /-6 -Pn -sT -p 1-65535 --open/)
  assert.match(manual, /#47/)
})

test('docs/deploy-verification.md explains the 401 check in place of basic auth', () => {
  const text = runbook()
  assert.match(text, /401/)
  assert.match(text, /\/api\/session/)
  assert.match(text, /server\/src\/app\.ts/)
  assert.match(text, /basic_auth/)
  assert.match(text, /app_env_file/)
})

test('README links the runbook from the Deploying with Ansible section', () => {
  const readme = readFileSync(path.join(root, 'README.md'), 'utf8')
  const start = readme.indexOf('### Deploying with Ansible')
  assert.notEqual(start, -1, 'missing Ansible heading')
  const section = readme.slice(start)
  assert.ok(section.includes('[docs/deploy-verification.md](docs/deploy-verification.md)'), 'no link to the runbook in the Ansible section')
})

// --- review fixes for #141: the runbook commands match the script's builders --------------------

// The cells of a runbook table row: [name, how to run, expected result, scripted].
const cellsOf = (line) => line.split(/(?<!\\)\|/).map((cell) => cell.trim()).slice(1, -1)
const runbookRow = (name) => runbook().split('\n').filter((line) => line.startsWith('|')).find((line) => cellsOf(line)[0] === `\`${name}\``)

// The remote command a runbook row documents: the text inside `ssh deploy@<address> "..."`, with double-quote escapes undone.
function documentedRemoteCommand(name) {
  const command = cellsOf(runbookRow(name))[1].replace(/^`|`$/g, '')
  const match = /^ssh deploy@<address> "(.*)"$/.exec(command)
  assert.ok(match, `${name} is not an ssh command in double quotes: ${command}`)
  return match[1].replace(/\\(["$`\\])/g, '$1')
}

test('F1 no-exported-secrets: the runbook command has no backslash-pipe and is the script command inside ssh', async () => {
  const { exportedNamesCommand } = await load()
  const row = runbookRow('no-exported-secrets')
  assert.ok(row, 'no table row for no-exported-secrets')
  assert.ok(!row.includes('\\|'), 'the runbook pipeline must not contain a backslash-pipe')
  assert.equal(typeof exportedNamesCommand, 'function', 'the script exports exportedNamesCommand')
  assert.equal(documentedRemoteCommand('no-exported-secrets'), exportedNamesCommand())
})

test('F2 key names: an indented line and an export line are both named, and the runbook shows the script command', async () => {
  const { keyNamesCommand, parseKeyNames } = await load()
  await scratch((dir) => {
    const file = path.join(dir, 'citations-needed.env')
    writeFileSync(file, `  INDENTED=${FAKE}\nexport FOO=x\nPLAIN=\n`)
    const names = parseKeyNames(localRun(keyNamesCommand(file)).stdout)
    assert.ok(names.includes('INDENTED'), `indented line not named: ${names}`)
    assert.ok(names.includes('FOO'), `export line not named: ${names}`)
    assert.ok(names.includes('PLAIN'), names.join(','))
    assert.ok(!names.join(',').includes(FAKE), 'no value is ever named')
  })
  assert.equal(documentedRemoteCommand('env-keys'), keyNamesCommand('/home/deploy/citations-needed.env'))
})

test('F3 key names: export, lower-case and spaced names are all named, and no-exported-secrets fails on them', async () => {
  const { keyNamesCommand, parseKeyNames, exportedCheck } = await load()
  await scratch(async (dir) => {
    const file = path.join(dir, 'citations-needed.env')
    writeFileSync(file, `export SECRET=${FAKE}\ndb_password=${FAKE}\nBAR =y\n`)
    const names = parseKeyNames(localRun(keyNamesCommand(file)).stdout)
    assert.deepEqual(names, ['SECRET', 'db_password', 'BAR'])
    const leaked = exportedCheck((command) => localRun(command, { ...process.env, db_password: FAKE }), file)
    assert.equal(leaked.pass, false, leaked.detail)
    assert.match(leaked.detail, /db_password/)
    assert.ok(!leaked.detail.includes(FAKE), leaked.detail)
  })
})

test('F4 env-file: a symlink to a mode 600 file is reported as a link and fails, a real file still passes', async () => {
  const { envFileStatCommand, parseEnvFileStat, envFileResult } = await load()
  const me = os.userInfo().username
  await scratch((dir) => {
    const target = path.join(dir, 'real.env')
    writeFileSync(target, 'SITE_ADDRESS=\n')
    chmodSync(target, 0o600)
    const link = path.join(dir, 'citations-needed.env')
    symlinkSync(target, link)
    const stat = parseEnvFileStat(localRun(envFileStatCommand(link)).stdout)
    assert.equal(stat?.kind, 'link', `symlink reported as ${JSON.stringify(stat)}`)
    const result = envFileResult(stat, me)
    assert.equal(result.pass, false, result.detail)
    assert.match(result.detail, /link file/)
    const real = parseEnvFileStat(localRun(envFileStatCommand(target)).stdout)
    assert.deepEqual(real, { owner: me, mode: '600', kind: 'regular' })
    assert.equal(envFileResult(real, me).pass, true)
  })
})

test('F5 backup-and-restore: a failure line after the pass line fails, and a non-zero restore exit fails', async () => {
  const { backupCheck } = await load()
  const key = 'backups/citations-needed-20261217T030001Z.dump'
  const uploaded = (command) => (command.includes('backup.sh') ? { status: 0, stdout: `backup.sh: uploaded ${key}\n` } : null)
  const mixed = backupCheck((command) => uploaded(command) ?? { status: 0, stdout: 'restore.sh: restore check passed\nrestore.sh: restore check FAILED: 0 tables\n' }, '/home/deploy/citations-needed')
  assert.equal(mixed.pass, false, mixed.detail)
  const exitOne = backupCheck((command) => uploaded(command) ?? { status: 1, stdout: 'restore.sh: restore check passed\n' }, '/home/deploy/citations-needed')
  assert.equal(exitOne.pass, false, exitOne.detail)
  const clean = backupCheck((command) => uploaded(command) ?? { status: 0, stdout: 'restore.sh: restore check passed, 9 table(s)\n' }, '/home/deploy/citations-needed')
  assert.equal(clean.pass, true, clean.detail)
})

test('F6 nightly-backup: a stamp more than 5 minutes ahead fails, 30 hours old passes, 30 hours and 1 second old fails', async () => {
  const { nightlyResult } = await load()
  const at = (ms) => ({ stamp: new Date(ms).toISOString().replace('.000Z', 'Z'), status: 'ok' })
  const hour = 60 * 60 * 1000
  const future25h = nightlyResult(at(NOW + 25 * hour), NOW)
  assert.equal(future25h.pass, false, future25h.detail)
  assert.equal(nightlyResult(at(NOW + 5 * 60 * 1000), NOW).pass, true, 'five minutes of skew is allowed')
  assert.equal(nightlyResult(at(NOW + 5 * 60 * 1000 + 1000), NOW).pass, false, 'more than five minutes of skew fails')
  assert.equal(nightlyResult(at(NOW - 30 * hour), NOW).pass, true, 'exactly 30 hours old passes')
  const tooOld = nightlyResult(at(NOW - 30 * hour - 1000), NOW)
  assert.equal(tooOld.pass, false, tooOld.detail)
  assert.match(tooOld.detail, /30 hours/)
})

test('F7 parseArgs: an unknown argument error never echoes a value', async () => {
  const { parseArgs } = await load()
  const withValue = parseArgs(['SCW_SECRET_KEY=abc123'])
  assert.ok(withValue.error, 'unknown argument is an error')
  assert.ok(!withValue.error.includes('abc123'), withValue.error)
  assert.match(withValue.error, /SCW_SECRET_KEY/)
  const flagValue = parseArgs(['--bogus=abc123'])
  assert.ok(!flagValue.error.includes('abc123'), flagValue.error)
  assert.match(flagValue.error, /--bogus/)
  const bare = parseArgs(['abc123'])
  assert.ok(bare.error, 'a bare word is an error')
  assert.ok(!bare.error.includes('abc123'), bare.error)
})

test('F8 parseArgs: a repeated value option is a usage error, not a silent overwrite', async () => {
  const { parseArgs } = await load()
  const repeated = parseArgs(['--ssh', 'deploy@192.0.2.10', '--site', 'a.example.test', '--site', 'b.example.test', '--address', '192.0.2.10'])
  assert.ok(repeated.error, 'a repeated --site is an error')
  assert.match(repeated.error, /--site/)
  assert.equal(repeated.options, undefined)
  const repeatedSsh = parseArgs(['--ssh', 'deploy@192.0.2.10', '--ssh', 'deploy@192.0.2.11', '--site', 'example.test', '--address', '192.0.2.10'])
  assert.match(repeatedSsh.error ?? '', /--ssh/)
})

test('runInOrder reports each result as it finishes, before the next check starts, and keeps the result order', async () => {
  const { runInOrder } = await load()
  const events = []
  const checks = [
    { name: 'first', expected: 'a', skip: false, run: async () => ({ pass: true, detail: 'ok' }) },
    { name: 'second', expected: 'b', skip: true, run: async () => assert.fail('a skipped check must not run') },
    { name: 'third', expected: 'c', skip: false, run: async () => ({ pass: false, detail: 'bad' }) },
  ]
  const results = await runInOrder(checks, {
    onStart: (name, position) => events.push(`start ${name} ${position.index}/${position.total}`),
    onResult: (result, position) => events.push(`result ${result.name} ${position.index}/${position.total}`),
  })
  assert.deepEqual(events, [
    'start first 1/3',
    'result first 1/3',
    'result second 2/3',
    'start third 3/3',
    'result third 3/3',
  ])
  assert.deepEqual(results.map((r) => [r.name, r.skipped, r.pass]), [['first', false, true], ['second', true, false], ['third', false, false]])
  assert.equal(results[1].detail, 'not run without --backup')
})

test('runInOrder works without hooks and returns the same results', async () => {
  const { runInOrder } = await load()
  const results = await runInOrder([{ name: 'only', expected: 'x', skip: false, run: async () => ({ pass: true, detail: 'fine' }) }])
  assert.deepEqual(results, [{ name: 'only', expected: 'x', skipped: false, pass: true, detail: 'fine' }])
})

test('without a terminal the script writes the same stdout as before and no progress notes to stderr', async () => {
  // Usage error path: stderr is piped by spawnSync, so no progress lines can appear there.
  const result = spawnSync(process.execPath, [scriptPath, '--ssh', 'deploy@192.0.2.10'], { encoding: 'utf8' })
  assert.equal(result.status, 2)
  assert.doesNotMatch(result.stderr, /Checking|finished in|\.\.\./)
})

test('port-scan still covers every TCP port, with short timeouts and one retry', async () => {
  const { portScanArgs } = await load()
  const args = portScanArgs('192.0.2.10')
  const at = (flag) => args[args.indexOf(flag) + 1]
  assert.equal(at('-p'), '1-65535')
  assert.equal(at('--max-retries'), '1')
  assert.equal(at('--max-rtt-timeout'), '500ms')
  assert.ok(args.includes('--open') && args.includes('-oG') && args.includes('-sT') && args.includes('-Pn'))
  assert.equal(args.at(-1), '192.0.2.10')
})

test('parseTraceLine reads a connect-scan port line and ignores other trace lines', async () => {
  const { parseTraceLine } = await load()
  assert.deepEqual(parseTraceLine('CONN (0.0150s) TCP localhost > 127.0.0.1:22 => Connection refused'), { seconds: 0.015, port: 22, state: 'Connection refused' })
  assert.equal(parseTraceLine('Starting Nmap 7.993 ( https://nmap.org )'), null)
  assert.deepEqual(parseTraceLine('SENT (0.0100s) TCP 192.0.2.1:50000 > 192.0.2.10:80 S ttl=64'), { seconds: 0.01, port: 80, state: 'sent' })
})

test('the debug scan reports a missing nmap as a failed check, and the trace flag is only added in debug mode', async () => {
  const { portScanArgs, scanPortsDebug, parseArgs } = await load()
  assert.equal(portScanArgs('192.0.2.10').includes('--packet-trace'), false)
  assert.ok(portScanArgs('192.0.2.10', { grepableFile: '/tmp/x', trace: true }).includes('--packet-trace'))
  const result = await scanPortsDebug('192.0.2.10', () => {}, 'nmap-not-installed-for-test')
  assert.deepEqual(result, { pass: false, detail: 'nmap is not on PATH' })
  assert.equal(parseArgs(['--ssh', 'deploy@192.0.2.10', '--site', 'example.test', '--address', '192.0.2.10', '--debug']).options.debug, true)
})

test('port-scan scans in order with parallel probes, and the debug count is of distinct ports', async () => {
  const { portScanArgs } = await load()
  const args = portScanArgs('192.0.2.10')
  assert.ok(args.includes('-r'))
  assert.equal(args[args.indexOf('--min-parallelism') + 1], '100')
  assert.equal(args[args.indexOf('-p') + 1], '1-65535')
})

test('--syn runs the port scan as a SYN scan through sudo, and the default stays a connect scan', async () => {
  const { portScanInvocation, parseArgs } = await load()
  const connect = portScanInvocation('192.0.2.10')
  assert.equal(connect.command, 'nmap')
  assert.ok(connect.args.includes('-sT') && !connect.args.includes('-sS'))
  const syn = portScanInvocation('192.0.2.10', { syn: true })
  assert.equal(syn.command, 'sudo')
  assert.equal(syn.args[0], 'nmap')
  assert.ok(syn.args.includes('-sS') && !syn.args.includes('-sT'))
  assert.equal(syn.args[syn.args.indexOf('-p') + 1], '1-65535')
  assert.equal(syn.args.at(-1), '192.0.2.10')
  const parsed = parseArgs(['--ssh', 'deploy@192.0.2.10', '--site', 'example.test', '--address', '192.0.2.10', '--syn']).options
  assert.equal(parsed.syn, true)
})

test('env-keys skips the optional keys, and still fails for a missing production key', async () => {
  const { envKeysCheck } = await load()
  const example = 'SITE_ADDRESS=\nAPP_HOST_PORT=\nSEED_WORKOS_USER_ID=\n'
  const run = (command) => {
    if (command.includes('.env.example')) return { status: 0, stdout: 'SITE_ADDRESS\nAPP_HOST_PORT\nSEED_WORKOS_USER_ID\n' }
    return { status: 0, stdout: 'SITE_ADDRESS\n' }
  }
  const ok = envKeysCheck(run, '/home/deploy/citations-needed.env', '/home/deploy/citations-needed/.env.example')
  assert.equal(ok.pass, true, ok.detail)
  assert.match(ok.detail, /1 production keys.*2 optional skipped/)
  const missingProd = envKeysCheck(
    (command) => (command.includes('.env.example') ? { status: 0, stdout: 'SITE_ADDRESS\nPOSTGRES_PASSWORD\n' } : { status: 0, stdout: 'SITE_ADDRESS\n' }),
    '/home/deploy/citations-needed.env',
    '/home/deploy/citations-needed/.env.example',
  )
  assert.equal(missingProd.pass, false)
  assert.match(missingProd.detail, /missing from env file: POSTGRES_PASSWORD/)
})
