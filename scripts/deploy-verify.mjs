// Runs the #47 deploy checks against one host from the operator's machine. Prints one PASS, FAIL or SKIP line per check.
// Usage: node scripts/deploy-verify.mjs --ssh <target> --site <SITE_ADDRESS> --address <IPv4>
//          [--app-dir /home/deploy/citations-needed] [--env-file /home/deploy/citations-needed.env]
//          [--deploy-user deploy] [--backup] [--debug] [--syn]
// Exit 0 when every check passes, 1 when any fails, 2 for a usage error. Only --backup writes to the host or the bucket. --debug prints each port the scan checks, to stderr. --syn runs the port scan as a SYN scan through sudo (much faster).
// Secrets never reach the output: .env is read as key names only, and compose config is parsed in memory.
import { spawn, spawnSync } from 'node:child_process'
import { promises as dns } from 'node:dns'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import tls from 'node:tls'

export const CHECK_NAMES = [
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
]

const DEFAULTS = { appDir: '/home/deploy/citations-needed', envFile: '/home/deploy/citations-needed.env', deployUser: 'deploy' }
const COMPOSE = 'docker compose -f compose.yaml -f compose.prod.yaml'
const OPEN_PORTS = [22, 80, 443]
const NIGHTLY_WINDOW_MS = 30 * 60 * 60 * 1000
const CLOCK_SKEW_MS = 5 * 60 * 1000
const HTTP_TIMEOUT_MS = 15000
const BACKUP_ENV_NAMES = ['BACKUP_BUCKET', 'BACKUP_REGION', 'BACKUP_RETENTION_DAYS', 'SCW_ACCESS_KEY', 'SCW_SECRET_KEY', 'DATABASE_URL']
const BACKUP_KEY = /^backups\/citations-needed-[0-9TZ]+\.dump$/
const KEY_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/
// Keys in .env.example that the production env file does not need: local development only (APP_HOST_PORT,
// SEED_WORKOS_USER_ID), or optional (EXPOSE_BUILD_INFO is staging only, APP_BUILD_SHA comes from the image).
const OPTIONAL_KEYS = ['APP_HOST_PORT', 'SEED_WORKOS_USER_ID', 'EXPOSE_BUILD_INFO', 'APP_BUILD_SHA', 'APP_IMAGE']
const USAGE = `Usage: node scripts/deploy-verify.mjs --ssh <target> --site <SITE_ADDRESS> --address <IPv4>
                              [--app-dir DIR] [--env-file FILE] [--deploy-user USER] [--backup]

Runs the deploy checks from docs/deploy-verification.md against one host.
  --ssh <target>      ssh target for the deploy user, for example deploy@203.0.113.10
  --site <name>       public host name Caddy serves (SITE_ADDRESS)
  --address <IPv4>    the host's public IPv4 address
  --app-dir DIR       checkout on the host (default /home/deploy/citations-needed)
  --env-file FILE     env file on the host (default /home/deploy/citations-needed.env)
  --deploy-user USER  owner the env file must have (default deploy)
  --backup            also write one dump to the bucket and restore-check it (default: off)
  --debug             print each port the port scan checks, with a progress line every 10 seconds (stderr)
  --syn               run the port scan as a SYN scan with sudo (much faster; asks for your password once)`

// Quotes a value for one POSIX shell word. Used for every path or key that goes into a remote command.
export function shQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`
}

// Parses the command line. Returns { options } or { error }. --help returns { options } with help set.
export function parseArgs(argv) {
  const options = { ssh: undefined, site: undefined, address: undefined, ...DEFAULTS, backup: false, debug: false, syn: false, help: false }
  const valued = { '--ssh': 'ssh', '--site': 'site', '--address': 'address', '--app-dir': 'appDir', '--env-file': 'envFile', '--deploy-user': 'deployUser' }
  const seen = new Set()
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i]
    if (flag === '--help' || flag === '-h') {
      options.help = true
    } else if (flag === '--backup') {
      options.backup = true
    } else if (flag === '--debug') {
      options.debug = true
    } else if (flag === '--syn') {
      options.syn = true
    } else if (Object.hasOwn(valued, flag)) {
      if (seen.has(flag)) return { error: `${flag} given more than once` }
      seen.add(flag)
      const value = argv[i + 1]
      if (value === undefined || value.startsWith('--')) return { error: `${flag} needs a value` }
      options[valued[flag]] = value
      i++
    } else {
      // Echo only the name before the first =: text after it may be a secret. A bare word with no = is not echoed at all.
      if (flag.includes('=')) return { error: `unknown argument ${flag.split('=')[0]}` }
      if (flag.startsWith('-')) return { error: `unknown argument ${flag}` }
      return { error: 'unexpected argument (not an option)' }
    }
  }
  if (options.help) return { options }
  for (const flag of ['ssh', 'site', 'address']) {
    if (!options[flag]) return { error: `--${flag} is required` }
  }
  if (options.ssh.startsWith('-') || /\s/.test(options.ssh)) return { error: '--ssh must be a target such as deploy@203.0.113.10' }
  if (!/^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(options.site)) return { error: '--site must be a host name' }
  if (!isIPv4(options.address)) return { error: '--address must be an IPv4 address' }
  for (const flag of ['appDir', 'envFile']) {
    if (!/^\/[^\s\0]*$/.test(options[flag])) return { error: `${flag} must be an absolute path without spaces` }
  }
  if (!/^[a-z_][a-z0-9_-]*$/i.test(options.deployUser)) return { error: '--deploy-user must be a user name' }
  return { options }
}

function isIPv4(text) {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text ?? '')
  return match !== null && match.slice(1).every((octet) => Number(octet) <= 255)
}

// A check runs only when it is selected. backup-and-restore needs --backup.
export function shouldRun(name, options) {
  return name !== 'backup-and-restore' || options.backup === true
}

export function formatLine({ name, pass, detail, expected }) {
  return `${pass ? 'PASS' : 'FAIL'} ${name}: ${detail} (expected: ${expected})`
}

// --- command builders (pure: the same strings run over ssh on the host, or locally in tests) -----------

// Prints "owner mode kind" for a file. os.lstat does not follow symlinks, so a link is kind "link"; the mode is octal without the 0o prefix.
const STAT_PY =
  'import os,pwd,stat,sys; st=os.lstat(sys.argv[1]); print(pwd.getpwuid(st.st_uid).pw_name, oct(stat.S_IMODE(st.st_mode))[2:], "link" if stat.S_ISLNK(st.st_mode) else "regular" if stat.S_ISREG(st.st_mode) else "other")'

export function envFileStatCommand(file) {
  return `python3 -c ${shQuote(STAT_PY)} ${shQuote(file)}`
}

// Prints the name before = for each key line. Values never leave awk.
const KEY_NAMES_AWK = '{ sub(/^[ \\t]*/, ""); sub(/^export[ \\t]+/, ""); if (match($0, /^[A-Za-z_][A-Za-z0-9_]*/) && substr($0, RLENGTH + 1) ~ /^[ \\t]*=/) print substr($0, 1, RLENGTH) }'

export function keyNamesCommand(file) {
  return `awk ${shQuote(KEY_NAMES_AWK)} ${shQuote(file)}`
}

export function composeCommand(appDir, args) {
  return `cd ${shQuote(appDir)} && ${COMPOSE} ${args}`
}

export function backupCommand(appDir) {
  return composeCommand(appDir, 'run --rm backup /usr/local/bin/backup.sh')
}

export function restoreCommand(appDir, key) {
  return composeCommand(appDir, `run --rm backup /usr/local/bin/restore.sh ${shQuote(key)}`)
}

export function logsCommand(appDir) {
  return composeCommand(appDir, 'logs --no-color --since 30h backup')
}

// Runs a command on the host, or locally in tests. Returns { status, stdout }. stderr is dropped, never shown.
export function sshRunner(target) {
  return (command) => {
    const result = spawnSync('ssh', ['-o', 'BatchMode=yes', target, command], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    return { status: result.status ?? -1, stdout: result.stdout ?? '' }
  }
}

// --- parsers (pure) ------------------------------------------------------------------------------------

// Returns the distinct key names in order, from awk's output (one name per line).
export function parseKeyNames(text) {
  return [...new Set(text.split(/\r?\n/).filter((line) => KEY_NAME.test(line)))]
}

// Returns the names from `env | cut -d= -f1` that are also key names of the env file.
export function exportedSecretNames(envNames, shellNamesText) {
  const exported = new Set(shellNamesText.split(/\r?\n/))
  return envNames.filter((name) => exported.has(name))
}

export function parseEnvFileStat(text) {
  const match = /^(\S+) ([0-7]+) (regular|link|other)$/m.exec(text.trim())
  return match ? { owner: match[1], mode: match[2], kind: match[3] } : null
}

// Returns the ports whose state is open in an nmap -oG Ports: field, sorted.
export function parseNmapPorts(text) {
  const ports = []
  for (const line of text.split(/\r?\n/)) {
    const field = /\bPorts: ([^\t]*)/.exec(line)
    if (!field) continue
    for (const match of field[1].matchAll(/(\d+)\/open\/tcp\b/g)) ports.push(Number(match[1]))
  }
  return ports.sort((a, b) => a - b)
}

// Returns the backup object key printed by backup.sh, only when it has the expected shape.
export function parseBackupKey(text) {
  const match = /^backup\.sh: uploaded (\S+)$/m.exec(text)
  return match && BACKUP_KEY.test(match[1]) ? match[1] : null
}

// Returns the last nightly.sh line that reports a backup result, or null.
export function parseNightly(text) {
  let last = null
  for (const match of text.matchAll(/nightly\.sh: (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z) backup (ok|failed)\b/g)) {
    last = { stamp: match[1], status: match[2] }
  }
  return last
}

// Returns the names of compose services whose environment lacks a required key. Values are never read into the result.
export function composeProblems(config, envNames) {
  const required = { app: envNames, migrate: envNames, db: ['POSTGRES_PASSWORD'], backup: BACKUP_ENV_NAMES }
  const problems = envNames.length === 0 ? ['env file has no keys'] : []
  for (const [service, names] of Object.entries(required)) {
    const environment = config?.services?.[service]?.environment ?? {}
    const missing = names.filter((name) => !Object.hasOwn(environment, name))
    if (missing.length > 0) problems.push(`${service} lacks ${missing.join(', ')}`)
  }
  return problems
}

// --- check results (pure) --------------------------------------------------------------------------------

export function dnsResult(site, addresses, address) {
  if (addresses.length === 0) return { pass: false, detail: `${site} has no IPv4 address` }
  const pass = addresses.includes(address)
  return { pass, detail: `${site} resolves to ${addresses.join(', ')}` }
}

export async function dnsCheck(site, address, resolve4 = dns.resolve4) {
  try {
    return dnsResult(site, await resolve4(site), address)
  } catch (error) {
    return { pass: false, detail: `${site} did not resolve (${error.code ?? 'error'})` }
  }
}

// Judges a certificate from tls.connect's getPeerCertificate(). Names must cover the site, and the end date must be in the future.
export function certificateResult(cert, site, now = Date.now()) {
  const problems = []
  const certificate = cert ?? {}
  if (tls.checkServerIdentity(site, certificate)) problems.push(`certificate does not name ${site}`)
  const validTo = Date.parse(certificate.valid_to)
  if (Number.isNaN(validTo)) problems.push('certificate has no valid end date')
  else if (validTo <= now) problems.push(`certificate expired ${certificate.valid_to}`)
  if (problems.length > 0) return { pass: false, detail: problems.join('; ') }
  return { pass: true, detail: `names ${site}, valid until ${certificate.valid_to}` }
}

export function certificateCheck(site, now = Date.now()) {
  return new Promise((resolve) => {
    const socket = tls.connect({ host: site, port: 443, servername: site, rejectUnauthorized: true })
    socket.setTimeout(HTTP_TIMEOUT_MS, () => socket.destroy(new Error('timeout')))
    socket.once('secureConnect', () => {
      const cert = socket.getPeerCertificate()
      socket.end()
      resolve(certificateResult(cert, site, now))
    })
    socket.once('error', (error) => resolve({ pass: false, detail: `TLS to ${site}:443 failed (${error.code ?? error.message})` }))
  })
}

export function unauthenticatedResult(status) {
  const detail = `GET /api/session without a cookie returned ${status}`
  return { pass: status === 401, detail }
}

export async function unauthenticatedCheck(site, fetchImpl = fetch) {
  try {
    const response = await fetchImpl(`https://${site}/api/session`, {
      redirect: 'manual',
      headers: {},
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
    })
    return unauthenticatedResult(response.status)
  } catch (error) {
    return { pass: false, detail: `request to ${site} failed (${error.cause?.code ?? error.name})` }
  }
}

export function portScanResult(ports) {
  const pass = ports.length === OPEN_PORTS.length && ports.every((port, i) => port === OPEN_PORTS[i])
  return { pass, detail: `open TCP ports: ${ports.join(', ') || 'none'}` }
}

// The nmap arguments for the port scan. It still covers every TCP port (1-65535). The host firewall drops packets to
// closed ports, so nmap waits out each one; a short round-trip timeout and one retry stop that wait from dominating.
export function portScanArgs(address, { grepableFile = '-', trace = false, syn = false } = {}) {
  // -r scans ports in order, so the last port reached is a real measure of progress. --min-parallelism keeps many probes in flight.
  const args = ['-Pn', syn ? '-sS' : '-sT', '-r', '-p', '1-65535', '--open', '--max-retries', '1', '--max-rtt-timeout', '500ms', '--min-parallelism', '100', '-oG', grepableFile]
  if (trace) args.push('--packet-trace')
  return [...args, address]
}

// One connect-scan line from nmap --packet-trace, such as "CONN (0.0150s) TCP localhost > 127.0.0.1:22 => Connection refused".
// A SYN scan trace has a SENT line per probe instead, which is read as state "sent".
export function parseTraceLine(line) {
  const connect = /^CONN \((\d+\.\d+)s\) TCP \S+ > [^:\s]+:(\d+) => (.+)$/.exec(line)
  if (connect) return { seconds: Number(connect[1]), port: Number(connect[2]), state: connect[3] }
  const sent = /^SENT \((\d+\.\d+)s\) TCP \S+ > [^:\s]+:(\d+) /.exec(line)
  return sent ? { seconds: Number(sent[1]), port: Number(sent[2]), state: 'sent' } : null
}

// The command and arguments for the port scan. A SYN scan needs root, so it runs nmap through sudo.
export function portScanInvocation(address, options = {}) {
  const args = portScanArgs(address, options)
  return options.syn ? { command: 'sudo', args: ['nmap', ...args] } : { command: 'nmap', args }
}

// Debug port scan. Streams nmap's per-port trace to log() as it runs, with a progress line every 10 seconds, so a stall
// shows the last port reached. The result comes from the grepable output file, as in the normal scan.
export function scanPortsDebug(address, log, command = 'nmap', options = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'deploy-verify-'))
  const file = path.join(dir, 'grepable.txt')
  return new Promise((resolve) => {
    // nmap writes two trace lines per port (pending, then the result), so count distinct ports, not lines.
    const reported = new Set()
    let last = null
    const startedAt = Date.now()
    const timer = setInterval(() => {
      const elapsed = ((Date.now() - startedAt) / 1000).toFixed(0)
      log(`still scanning after ${elapsed}s: ${reported.size} of 65535 ports reported, last port ${last ? `${last.port} at ${last.seconds}s` : 'none yet'}`)
    }, 10000)
    const finish = (result) => {
      clearInterval(timer)
      rmSync(dir, { recursive: true, force: true })
      resolve(result)
    }
    const invocation = portScanInvocation(address, { grepableFile: file, trace: true, syn: options.syn })
    // A SYN scan runs through sudo; otherwise the command passed in (nmap by default) runs the connect scan.
    const child = spawn(options.syn ? invocation.command : command, invocation.args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let buffered = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      buffered += chunk
      const lines = buffered.split(/\r?\n/)
      buffered = lines.pop()
      for (const line of lines) {
        const entry = parseTraceLine(line)
        if (!entry) continue
        reported.add(entry.port)
        last = entry
        log(`port ${entry.port}: ${entry.state} (${entry.seconds}s)`)
      }
    })
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk) => {
      for (const line of chunk.split(/\r?\n/)) if (line.trim()) log(`nmap: ${line}`)
    })
    child.on('error', (error) => {
      if (error.code === 'ENOENT') finish({ pass: false, detail: 'nmap is not on PATH' })
      else finish({ pass: false, detail: `nmap failed (${error.code})` })
    })
    child.on('close', (status) => {
      if (status !== 0) return finish({ pass: false, detail: `nmap exited ${status}` })
      let text = ''
      try {
        text = readFileSync(file, 'utf8')
      } catch {
        return finish({ pass: false, detail: 'nmap produced no grepable output' })
      }
      finish(portScanResult(parseNmapPorts(text)))
    })
  })
}

// TCP connect scan of every port from the operator's machine. Still slow, but a few minutes rather than longer.
export function scanPorts(address, command = 'nmap', options = {}) {
  const invocation = portScanInvocation(address, { syn: options.syn })
  const result = spawnSync(options.syn ? invocation.command : command, invocation.args, {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  if (result.error?.code === 'ENOENT') return { pass: false, detail: 'nmap is not on PATH' }
  if (result.error) return { pass: false, detail: `nmap failed (${result.error.code})` }
  if (result.status !== 0) return { pass: false, detail: `nmap exited ${result.status}` }
  return portScanResult(parseNmapPorts(result.stdout))
}

export function envFileResult(stat, deployUser) {
  if (!stat) return { pass: false, detail: 'env file missing or unreadable' }
  const pass = stat.owner === deployUser && stat.mode === '600' && stat.kind === 'regular'
  return { pass, detail: `owner ${stat.owner}, mode ${stat.mode}, ${stat.kind} file` }
}

// Returns the key names of a file on the host, or null when it cannot be read.
export function readKeyNames(run, file) {
  const result = run(keyNamesCommand(file))
  return result.status === 0 ? parseKeyNames(result.stdout) : null
}

export function envKeysCheck(run, envFile, exampleFile) {
  const envNames = readKeyNames(run, envFile)
  if (!envNames) return { pass: false, detail: 'env file missing or unreadable' }
  const exampleNames = readKeyNames(run, exampleFile)
  if (!exampleNames) return { pass: false, detail: '.env.example missing or unreadable' }
  // Keys the production host does not need are skipped (see OPTIONAL_KEYS).
  const required = exampleNames.filter((name) => !OPTIONAL_KEYS.includes(name))
  const missing = required.filter((name) => !envNames.includes(name))
  if (missing.length > 0) return { pass: false, detail: `missing from env file: ${missing.join(', ')} (${required.length} keys in .env.example)` }
  return { pass: true, detail: `env file has all ${required.length} production keys in .env.example (${exampleNames.length - required.length} optional skipped)` }
}

// Prints the exported variable names of a login shell, one per line. compgen -e needs no pipe, so the runbook shows this same string.
export function exportedNamesCommand() {
  return `bash -lc ${shQuote('compgen -e')}`
}

export function exportedCheck(run, envFile) {
  const envNames = readKeyNames(run, envFile)
  if (!envNames) return { pass: false, detail: 'env file missing or unreadable' }
  const shell = run(exportedNamesCommand())
  if (shell.status !== 0) return { pass: false, detail: `login shell did not run (exit ${shell.status})` }
  const exported = exportedSecretNames(envNames, shell.stdout)
  if (exported.length > 0) return { pass: false, detail: `exported in the login shell: ${exported.join(', ')}` }
  return { pass: true, detail: `none of the ${envNames.length} env file keys is exported in the login shell` }
}

export function composeCheck(run, appDir, envNames) {
  const result = run(composeCommand(appDir, 'config --format json'))
  if (result.status !== 0) return { pass: false, detail: `docker compose config exited ${result.status}` }
  let config
  try {
    config = JSON.parse(result.stdout)
  } catch {
    return { pass: false, detail: 'docker compose config did not print JSON' }
  }
  const problems = composeProblems(config, envNames)
  if (problems.length > 0) return { pass: false, detail: problems.join('; ') }
  return { pass: true, detail: `app and migrate carry all ${envNames.length} env keys, db has POSTGRES_PASSWORD, backup has its ${BACKUP_ENV_NAMES.length} keys` }
}

export function backupCheck(run, appDir) {
  const backup = run(backupCommand(appDir))
  if (backup.status !== 0) return { pass: false, detail: `backup.sh exited ${backup.status}` }
  const key = parseBackupKey(backup.stdout)
  if (!key) return { pass: false, detail: 'backup.sh did not print a valid uploaded key' }
  const restore = run(restoreCommand(appDir, key))
  if (restore.status !== 0) return { pass: false, detail: `restore.sh exited ${restore.status} for ${key}` }
  if (/restore check failed/i.test(restore.stdout)) return { pass: false, detail: `restore.sh reported a failed restore check for ${key}` }
  if (!/^restore\.sh: restore check passed/m.test(restore.stdout)) return { pass: false, detail: `restore.sh did not report a passed check for ${key}` }
  return { pass: true, detail: `uploaded ${key}, restore check passed` }
}

export function nightlyResult(found, now = Date.now()) {
  const none = { pass: false, detail: 'no nightly run in the last 30 hours' }
  if (!found) return none
  const age = now - Date.parse(found.stamp)
  if (age < -CLOCK_SKEW_MS || age > NIGHTLY_WINDOW_MS) return { pass: false, detail: `newest nightly run ${found.stamp} is outside the last 30 hours` }
  if (found.status !== 'ok') return { pass: false, detail: `nightly run ${found.stamp} failed` }
  return { pass: true, detail: `nightly run ${found.stamp} ok` }
}

// Debug output goes to stderr, one line per event, so it never mixes with the PASS, FAIL and SKIP lines on stdout.
const debugLog = (line) => process.stderr.write(`[debug] ${line}\n`)

// Runs every selected check in order and returns { name, expected, pass, detail, skipped }.
export async function runChecks(options, run = sshRunner(options.ssh), now = Date.now(), hooks = {}) {
  const { site, address, appDir, envFile, deployUser } = options
  const exampleFile = path.posix.join(appDir, '.env.example')
  const expected = {
    'dns-points-at-host': `${site} resolves to ${address}`,
    'https-certificate': `certificate names ${site}, is valid now, and verifies`,
    'unauthenticated-refused': 'GET /api/session without a cookie returns 401',
    'port-scan': `open TCP ports exactly ${OPEN_PORTS.join(', ')}`,
    'env-file': `owner ${deployUser}, mode 600, regular file`,
    'env-keys': 'every key in .env.example is in the env file',
    'no-exported-secrets': 'no env file key is exported in the login shell',
    'compose-resolves-env': 'compose config gives app and migrate every env key, db POSTGRES_PASSWORD, backup its six keys',
    'backup-and-restore': 'backup.sh uploads a dump and restore.sh prints restore check passed',
    'nightly-backup': 'newest nightly backup in the last 30 hours says ok',
  }
  const outcomes = {
    'dns-points-at-host': () => dnsCheck(site, address),
    'https-certificate': () => certificateCheck(site, now),
    'unauthenticated-refused': () => unauthenticatedCheck(site),
    'port-scan': () => (options.debug ? scanPortsDebug(address, debugLog, 'nmap', { syn: options.syn }) : scanPorts(address, 'nmap', { syn: options.syn })),
    'env-file': () => envFileResult(parseEnvFileStat(runOrEmpty(run, envFileStatCommand(envFile))), deployUser),
    'env-keys': () => envKeysCheck(run, envFile, exampleFile),
    'no-exported-secrets': () => exportedCheck(run, envFile),
    'compose-resolves-env': () => {
      const envNames = readKeyNames(run, envFile)
      return envNames ? composeCheck(run, appDir, envNames) : { pass: false, detail: 'env file missing or unreadable' }
    },
    'backup-and-restore': () => backupCheck(run, appDir),
    'nightly-backup': () => {
      const logs = run(logsCommand(appDir))
      if (logs.status !== 0) return { pass: false, detail: `docker compose logs exited ${logs.status}` }
      return nightlyResult(parseNightly(logs.stdout), now)
    },
  }
  const checks = CHECK_NAMES.map((name) => ({
    name,
    expected: expected[name],
    skip: !shouldRun(name, options),
    run: outcomes[name],
  }))
  return runInOrder(checks, hooks)
}

// Runs each check in order and returns the results in the same order. hooks.onStart(name, { index, total }) runs
// before a check starts, and hooks.onResult(result, { index, total }) runs as soon as its result is known, so a caller
// can print each line while later checks are still running. Skipped checks call onResult only.
export async function runInOrder(checks, hooks = {}) {
  const results = []
  for (const [i, check] of checks.entries()) {
    const position = { index: i + 1, total: checks.length }
    if (check.skip) {
      const result = { name: check.name, expected: check.expected, skipped: true, pass: false, detail: 'not run without --backup' }
      results.push(result)
      hooks.onResult?.(result, position)
      continue
    }
    hooks.onStart?.(check.name, position)
    const result = { name: check.name, expected: check.expected, skipped: false, ...(await check.run()) }
    results.push(result)
    hooks.onResult?.(result, position)
  }
  return results
}

// Returns the stdout of a command that succeeded, or '' when it failed (so the parser reports the check as failed).
function runOrEmpty(run, command) {
  const result = run(command)
  return result.status === 0 ? result.stdout : ''
}

async function main(argv) {
  const parsed = parseArgs(argv)
  if (parsed.error) {
    process.stderr.write(`${parsed.error}\n${USAGE}\n`)
    process.exitCode = 2
    return
  }
  if (parsed.options.help) {
    process.stdout.write(`${USAGE}\n`)
    return
  }
  // Result lines go to stdout as each check finishes, in the same order and format as before. Progress notes go to
  // stderr, and only when stderr is a terminal, so pipes and redirects see exactly the old output.
  const interactive = process.stderr.isTTY === true
  const startedAt = new Map()
  const note = (text) => {
    if (interactive) process.stderr.write(`${text}\n`)
  }
  const hooks = {
    onStart(name, { index, total }) {
      startedAt.set(name, Date.now())
      const slow = name === 'port-scan' ? ' (a full scan takes a few minutes)' : ''
      note(`[${index}/${total}] ${name}...${slow}`)
    },
    onResult(result, { index, total }) {
      if (result.skipped) process.stdout.write(`SKIP ${result.name}: ${result.detail} (expected: ${result.expected})\n`)
      else process.stdout.write(`${formatLine(result)}\n`)
      if (!result.skipped) {
        const seconds = ((Date.now() - (startedAt.get(result.name) ?? Date.now())) / 1000).toFixed(1)
        note(`[${index}/${total}] ${result.name} finished in ${seconds}s`)
      }
    },
  }
  if (parsed.options.syn) {
    // Ask for the sudo password now, in the terminal, so the scan never stops on a prompt in the middle of the checks.
    const auth = spawnSync('sudo', ['-v'], { stdio: 'inherit' })
    if (auth.status !== 0) {
      process.stderr.write('--syn needs sudo to run nmap, and sudo did not accept the password.\n')
      process.exitCode = 2
      return
    }
  }
  note(`Checking ${parsed.options.site} at ${parsed.options.address} (${CHECK_NAMES.length} checks, --backup ${parsed.options.backup ? 'on' : 'off'})...`)
  const results = await runChecks(parsed.options, undefined, undefined, hooks)
  process.exitCode = results.every((result) => result.skipped || result.pass) ? 0 : 1
}

// realpath on both sides: a temp dir can be a symlink (/var -> /private/var on macOS).
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) await main(process.argv.slice(2))
