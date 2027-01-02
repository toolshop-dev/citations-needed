import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { redactEnvironment } from './stack-config.mjs'
import { parseEnv, testKeyValue } from './worktree-env.mjs'

const root = path.resolve(import.meta.dirname, '..')
const read = (file) => readFileSync(path.join(root, file), 'utf8')
// Scratch directories left by earlier runs; the last test checks this run added none.
const scratchBefore = new Set(readdirSync(tmpdir()))
const hasCompose = spawnSync('docker', ['compose', 'version'], { encoding: 'utf8' }).status === 0
const skipNoDocker = hasCompose ? false : 'docker compose is not available'

// Resolves the compose files with a placeholder .env, in a scratch copy, so the
// test never reads or needs a real .env.
// extraEnv is added to the environment compose runs in; APP_HOST_PORT is always removed first, so a value in the
// developer's shell cannot change a test that expects it unset.
function composeConfig(files, extraEnv = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'stack-config-'))
  try {
    for (const file of [...files, 'Dockerfile']) copyFileSync(path.join(root, file), path.join(dir, path.basename(file)))
    copyFileSync(path.join(root, '.env.example'), path.join(dir, '.env'))
    const args = files.flatMap((file) => ['-f', path.join(dir, path.basename(file))])
    const env = { ...process.env, ...extraEnv }
    if (!('APP_HOST_PORT' in extraEnv)) delete env.APP_HOST_PORT
    const result = spawnSync('docker', ['compose', ...args, 'config', '--format', 'json'], { cwd: dir, encoding: 'utf8', env })
    assert.equal(result.status, 0, result.stderr)
    return JSON.parse(result.stdout)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const stack = (extraEnv) => composeConfig(['compose.yaml'], extraEnv)

function service(cfg, name) {
  assert.ok(cfg.services[name], `compose.yaml must define service "${name}"`)
  return cfg.services[name]
}

test('compose.yaml defines db, migrate and app', { skip: skipNoDocker }, () => {
  const cfg = stack()
  for (const name of ['db', 'migrate', 'app']) service(cfg, name)
})

test('db publishes no host port', { skip: skipNoDocker }, () => {
  assert.deepEqual(service(stack(), 'db').ports ?? [], [])
})

test('app publishes one random 127.0.0.1 host port for portless', { skip: skipNoDocker }, () => {
  const ports = (service(stack(), 'app').ports ?? []).map((p) => `${p.host_ip}:${p.published ?? ''}:${p.target}`)
  assert.deepEqual(ports, ['127.0.0.1::3000'])
  // Unset APP_HOST_PORT means a random port, so plain compose (no Tilt) is unchanged.
  assert.match(read('compose.yaml'), /^\s*- "127\.0\.0\.1:\$\{APP_HOST_PORT:-\}:3000"$/m)
})

test('APP_HOST_PORT=3123 publishes the app on host port 3123', { skip: skipNoDocker }, () => {
  const ports = (service(stack({ APP_HOST_PORT: '3123' }), 'app').ports ?? []).map((p) => `${p.host_ip}:${p.published ?? ''}:${p.target}`)
  assert.deepEqual(ports, ['127.0.0.1:3123:3000'])
})

test('migrate waits for healthy db, app waits for migrate to complete', { skip: skipNoDocker }, () => {
  const cfg = stack()
  assert.equal(service(cfg, 'migrate').depends_on?.db?.condition, 'service_healthy')
  assert.equal(service(cfg, 'app').depends_on?.migrate?.condition, 'service_completed_successfully')
})

test('db has a pg_isready healthcheck and keeps the pgdata volume', { skip: skipNoDocker }, () => {
  const cfg = stack()
  const db = service(cfg, 'db')
  assert.match((db.healthcheck?.test ?? []).join(' '), /pg_isready/)
  assert.ok(
    (db.volumes ?? []).some((v) => v.source === 'pgdata' && v.target === '/var/lib/postgresql/data'),
    'db must mount pgdata at /var/lib/postgresql/data',
  )
  assert.ok(Object.hasOwn(cfg.volumes ?? {}, 'pgdata'), 'pgdata must be a top-level named volume')
})

test('migrate and app reach the database at host db, not localhost', { skip: skipNoDocker }, () => {
  const cfg = stack()
  for (const name of ['migrate', 'app']) {
    const url = service(cfg, name).environment?.DATABASE_URL ?? ''
    assert.match(url, /@db:5432\//, `${name} DATABASE_URL`)
    assert.doesNotMatch(url, /localhost|127\.0\.0\.1/, `${name} DATABASE_URL`)
  }
})

test('migrate and app read secrets from .env, and compose.yaml has no literal password', { skip: skipNoDocker }, () => {
  const cfg = stack()
  // Compose folds env_file into "environment" in its JSON output, so check that a value that
  // exists only in .env (the placeholder copy used here) reaches both services.
  for (const name of ['migrate', 'app']) {
    assert.equal(service(cfg, name).environment?.APP_ORIGIN, 'http://localhost:5173', `${name} must read .env`)
  }
  const text = read('compose.yaml')
  assert.doesNotMatch(text, /^\s*POSTGRES_PASSWORD:\s*(?!\$\{)\S/m, 'POSTGRES_PASSWORD must not have a literal value')
  assert.doesNotMatch(text, /postgres:postgres/)
  assert.doesNotMatch(read('Dockerfile'), /POSTGRES_PASSWORD|postgres:postgres/)
})

test('the image starts the server only; migrations run in the migrate service', () => {
  const cmd = /^CMD (.+)$/m.exec(read('Dockerfile'))?.[1]
  assert.equal(cmd, '["node", "dist/index.js"]')
})

test('app and migrate take their image from APP_IMAGE, default to the local name, and keep their build for development', { skip: skipNoDocker }, () => {
  const local = stack({ APP_IMAGE: '' })
  for (const name of ['app', 'migrate']) {
    assert.equal(service(local, name).image, 'citations-needed', `${name} defaults to the local image`)
    assert.ok(service(local, name).build, `${name} keeps its build for local development`)
  }
  const pinned = 'rg.example.invalid/ns/citations-needed:0123456789abcdef0123456789abcdef01234567'
  const deployed = stack({ APP_IMAGE: pinned })
  for (const name of ['app', 'migrate']) assert.equal(service(deployed, name).image, pinned, `${name} uses APP_IMAGE`)
})

test('the image never copies .env, and .dockerignore excludes it (guard)', () => {
  assert.doesNotMatch(read('Dockerfile'), /^COPY .*\.env\b/m)
  assert.match(read('.dockerignore'), /^\.env$/m)
})

test('compose.yaml gives the app APP_ORIGIN from PORTLESS_ORIGIN, falling back to .env, and compose.prod.yaml uses https SITE_ADDRESS', () => {
  assert.match(read('compose.yaml'), /^\s*APP_ORIGIN: \$\{PORTLESS_ORIGIN:-\$\{APP_ORIGIN:-\}\}$/m)
  assert.match(read('compose.prod.yaml'), /^\s*APP_ORIGIN: https:\/\/\$\{SITE_ADDRESS:\?set SITE_ADDRESS in \.env\}$/m)
  assert.doesNotMatch(read('compose.yaml') + read('compose.prod.yaml'), /WORKOS_REDIRECT_URI|PORTLESS_CALLBACK/)
})

test('the Tiltfile REQUIRED_KEYS are exactly the four keys the stack needs from .env; APP_ORIGIN is not one of them', () => {
  const constant = /^REQUIRED_KEYS = \[([^\]]*)\]/m.exec(read('Tiltfile'))?.[1] ?? ''
  const keys = [...constant.matchAll(/'([A-Z][A-Z0-9_]*)'/g)].map((m) => m[1])
  assert.deepEqual([...keys].sort(), ['POSTGRES_PASSWORD', 'WORKOS_API_KEY', 'WORKOS_CLIENT_ID', 'WORKOS_COOKIE_PASSWORD'])
})

test('Tiltfile runs compose.yaml and orders db, migrate, app', () => {
  const tilt = read('Tiltfile')
  assert.match(tilt, /^\s*local_resource\('portless', serve_cmd='scripts\/portless-alias\.sh --watch ' \+ app_name, resource_deps=\['app'\], links=\[app_url\]/m)
  assert.match(tilt, /scripts\/worker-id\.sh --create/)
  // A worktree's .env is made before the Tiltfile reads .env, so the read sees the file the script wrote.
  assert.match(tilt, /node scripts\/worktree-env\.mjs --create/)
  assert.ok(tilt.indexOf('worktree-env.mjs --create') < tilt.indexOf("read_file('.env'"), 'the worktree .env must be made before it is read')
  assert.doesNotMatch(tilt, /os\.getenv/)
  assert.match(tilt, /^docker_compose\('compose\.yaml'\)/m)
  assert.match(tilt, /^dc_resource\('migrate',.*resource_deps=\['db'\]/m)
  assert.match(tilt, /^\s*dc_resource\('app',.*resource_deps=\['migrate'\]/m)
})

test('compose.dev.yaml publishes db on 127.0.0.1:5432 for local development', { skip: skipNoDocker }, () => {
  const cfg = composeConfig(['compose.yaml', 'compose.dev.yaml'])
  const ports = (service(cfg, 'db').ports ?? []).map((p) => `${p.host_ip}:${p.published ?? ''}:${p.target}`)
  assert.deepEqual(ports, ['127.0.0.1:5432:5432'])
})

test('db gets POSTGRES_PASSWORD only; migrate and app get every required key and DATABASE_URL built from it', { skip: skipNoDocker }, () => {
  const cfg = stack()
  const dbEnv = service(cfg, 'db').environment ?? {}
  assert.equal(dbEnv.POSTGRES_PASSWORD, 'change-me')
  for (const key of REQUIRED_KEYS.slice(1)) assert.equal(Object.hasOwn(dbEnv, key), false, `db must not get ${key}`)
  for (const name of ['migrate', 'app']) {
    const env = service(cfg, name).environment ?? {}
    for (const key of REQUIRED_KEYS) assert.ok(Object.hasOwn(env, key), `${name} must get ${key} from .env`)
    assert.equal(env.DATABASE_URL, `postgres://postgres:${env.POSTGRES_PASSWORD}@db:5432/citations_needed`, `${name} DATABASE_URL`)
  }
})

test('npm run stack:config prints the compose config with secret values redacted', { skip: skipNoDocker }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'stack-config-'))
  try {
    for (const file of ['compose.yaml', 'Dockerfile']) copyFileSync(path.join(root, file), path.join(dir, file))
    mkdirSync(path.join(dir, 'scripts'))
    copyFileSync(path.join(root, 'scripts/stack-config.mjs'), path.join(dir, 'scripts/stack-config.mjs'))
    copyFileSync(path.join(root, '.env.example'), path.join(dir, '.env'))
    const result = spawnSync('node', [path.join(dir, 'scripts/stack-config.mjs')], { cwd: dir, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
    // Checked without echoing the placeholder back in a failure message.
    assert.equal(result.stdout.includes('change-me'), false, 'a placeholder secret was printed')
    for (const name of ['WORKOS_CLIENT_ID', 'POSTGRES_PASSWORD', 'DATABASE_URL']) assert.ok(result.stdout.includes(name), `${name} must be listed`)
    assert.ok(result.stdout.includes('<redacted>'))
    const env = JSON.parse(result.stdout).services.migrate.environment
    assert.equal(env.WORKOS_API_KEY, '<redacted>')
    assert.ok(Object.hasOwn(env, 'WORKOS_CLIENT_ID'), 'a name that is not secret stays in the output')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('npm run stack:config says why it failed when docker is not on PATH, and exits non-zero', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'stack-config-'))
  try {
    const empty = path.join(dir, 'empty-bin')
    mkdirSync(empty)
    const result = spawnSync(process.execPath, [path.join(root, 'scripts/stack-config.mjs')], { cwd: root, encoding: 'utf8', env: { PATH: empty } })
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /docker/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('redactEnvironment redacts every secret-looking name, including token, credential, pass, private and URL names', () => {
  const secretNames = [
    'POSTGRES_PASSWORD', 'WORKOS_API_KEY', 'ANTHROPIC_API_KEY', 'SESSION_SECRET', 'ANTHROPIC_AUTH_TOKEN',
    'GITHUB_TOKEN', 'CLOUD_CREDENTIALS', 'DB_PASS', 'MIGRATE_URL', 'DATABASE_URL', 'PRIVATE_KEY_PATH', 'OAUTH_CLIENT_SECRET',
  ]
  const env = Object.fromEntries(secretNames.map((name) => [name, `${name.toLowerCase()}-value`]))
  const out = redactEnvironment(env)
  for (const name of secretNames) assert.equal(out[name], '<redacted>', `${name} must be redacted`)
})

test('redactEnvironment leaves ordinary names alone and does not change its input', () => {
  const env = { WORKOS_CLIENT_ID: 'user-one', PORT: '3000', PIPELINE_STRUCTURE_MODEL: 'anthropic:claude-haiku-5-5', WEB_DIST_DIR: '/app/web' }
  const out = redactEnvironment(env)
  assert.deepEqual(out, env)
  assert.ok(Object.hasOwn(env, 'WORKOS_CLIENT_ID'), 'a name that is not secret stays in the output')
})

// Copies what the Tiltfile needs into dir: the Tiltfile, compose.yaml, the Dockerfile, scripts/app-port.sh, which
// the Tiltfile runs for the app port, scripts/worker-id.sh, which the Tiltfile runs for a worktree's worker ID, and
// scripts/worktree-env.mjs, which the Tiltfile runs to make a worktree's .env.
function copyTiltfileFiles(dir) {
  for (const file of ['Tiltfile', 'compose.yaml', 'Dockerfile']) copyFileSync(path.join(root, file), path.join(dir, file))
  mkdirSync(path.join(dir, 'scripts'))
  copyFileSync(path.join(root, 'scripts/app-port.sh'), path.join(dir, 'scripts/app-port.sh'))
  copyFileSync(path.join(root, 'scripts/worker-id.sh'), path.join(dir, 'scripts/worker-id.sh'))
  copyFileSync(path.join(root, 'scripts/worktree-env.mjs'), path.join(dir, 'scripts/worktree-env.mjs'))
}

// Runs the Tiltfile in a scratch copy with the given POSTGRES_PASSWORD line.
function tiltfileRun(passwordLine) {
  const dir = mkdtempSync(path.join(tmpdir(), 'stack-tilt-'))
  try {
    copyTiltfileFiles(dir)
    writeFileSync(path.join(dir, '.env'), envWith({}).replace(/^POSTGRES_PASSWORD=.*$/m, passwordLine))
    const result = spawnSync('tilt', ['alpha', 'tiltfile-result', '-f', path.join(dir, 'Tiltfile')], { cwd: dir, encoding: 'utf8' })
    return { status: result.status, output: `${result.stdout}${result.stderr}` }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const hasTilt = spawnSync('tilt', ['version'], { encoding: 'utf8' }).status === 0
const skipNoTilt = hasTilt ? false : 'tilt is not available'

// Runs the Tiltfile in a scratch copy with exactly the given .env text.
function tiltfileRunEnv(envText) {
  const dir = mkdtempSync(path.join(tmpdir(), 'stack-tilt-'))
  try {
    copyTiltfileFiles(dir)
    writeFileSync(path.join(dir, '.env'), envText)
    const result = spawnSync('tilt', ['alpha', 'tiltfile-result', '-f', path.join(dir, 'Tiltfile')], { cwd: dir, encoding: 'utf8' })
    return { status: result.status, output: `${result.stdout}${result.stderr}` }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const REQUIRED_KEYS = ['POSTGRES_PASSWORD', 'WORKOS_CLIENT_ID', 'WORKOS_API_KEY', 'WORKOS_COOKIE_PASSWORD']
const envWith = (overrides) => {
  const values = { POSTGRES_PASSWORD: 'Safe-pass_1', WORKOS_CLIENT_ID: 'user-one', WORKOS_API_KEY: 'change-me', WORKOS_COOKIE_PASSWORD: 'change-me', ...overrides }
  return REQUIRED_KEYS.map((key) => (values[key] === undefined ? '' : `${key}=${values[key]}`)).filter(Boolean).join('\n') + '\n'
}

test('Tiltfile names every missing required key when .env is empty', { skip: skipNoTilt }, () => {
  const run = tiltfileRunEnv('')
  assert.equal(run.status, 5, run.output)
  for (const key of REQUIRED_KEYS) assert.match(run.output, new RegExp(key), `output must name ${key}`)
})

test('Tiltfile reports a required key that is present but empty, or whitespace only, as missing', { skip: skipNoTilt }, () => {
  const empty = tiltfileRunEnv(envWith({ WORKOS_COOKIE_PASSWORD: '' }))
  assert.equal(empty.status, 5, empty.output)
  assert.match(empty.output, /WORKOS_COOKIE_PASSWORD/)
  const spaces = tiltfileRunEnv(envWith({ WORKOS_CLIENT_ID: '   ' }))
  assert.equal(spaces.status, 5, spaces.output)
  assert.match(spaces.output, /WORKOS_CLIENT_ID/)
})

// Replaces one line of the placeholder .env, so a test can use a quoted, exported or commented form.
const withLine = (key, line) => envWith({}).replace(new RegExp(`^${key}=.*$`, 'm'), line)

test('Tiltfile treats a quoted empty value as missing, as Compose does', { skip: skipNoTilt }, () => {
  for (const line of ['WORKOS_COOKIE_PASSWORD=""', "WORKOS_COOKIE_PASSWORD=''"]) {
    const run = tiltfileRunEnv(withLine('WORKOS_COOKIE_PASSWORD', line))
    assert.equal(run.status, 5, `${line}\n${run.output}`)
    assert.match(run.output, /WORKOS_COOKIE_PASSWORD/)
  }
})

test('Tiltfile treats a value that is only an inline comment as missing, as the spec says', { skip: skipNoTilt }, () => {
  const run = tiltfileRunEnv(withLine('WORKOS_COOKIE_PASSWORD', 'WORKOS_COOKIE_PASSWORD= # set me'))
  assert.equal(run.status, 5, run.output)
  assert.match(run.output, /WORKOS_COOKIE_PASSWORD/)
})

test('Tiltfile accepts an exported POSTGRES_PASSWORD, as Compose does', { skip: skipNoTilt }, () => {
  const run = tiltfileRunEnv(withLine('POSTGRES_PASSWORD', 'export POSTGRES_PASSWORD=Safe-pass_1'))
  assert.equal(run.status, 0, run.output)
})

test('Tiltfile accepts a double-quoted POSTGRES_PASSWORD, after removing the quotes', { skip: skipNoTilt }, () => {
  const run = tiltfileRunEnv(withLine('POSTGRES_PASSWORD', 'POSTGRES_PASSWORD="Safe-pass_1"'))
  assert.equal(run.status, 0, run.output)
})

test('Tiltfile accepts an unquoted POSTGRES_PASSWORD with an inline comment, after removing the comment', { skip: skipNoTilt }, () => {
  const run = tiltfileRunEnv(withLine('POSTGRES_PASSWORD', 'POSTGRES_PASSWORD=Safe-pass_1 # note'))
  assert.equal(run.status, 0, run.output)
})

test('Tiltfile still refuses a quoted POSTGRES_PASSWORD with unsafe characters inside the quotes', { skip: skipNoTilt }, () => {
  const run = tiltfileRunEnv(withLine('POSTGRES_PASSWORD', 'POSTGRES_PASSWORD="p@ss/w"'))
  assert.equal(run.status, 5, run.output)
  assert.match(run.output, /POSTGRES_PASSWORD/)
})

test('Tiltfile accepts a .env that sets the four required keys and no optional ones', { skip: skipNoTilt }, () => {
  const run = tiltfileRunEnv(envWith({}))
  assert.equal(run.status, 0, run.output)
})

test('Tiltfile failure says how to fix .env and never prints a secret value', { skip: skipNoTilt }, () => {
  const run = tiltfileRunEnv(envWith({ POSTGRES_PASSWORD: 'zz-secret-pg', WORKOS_API_KEY: 'zz-secret-one', WORKOS_COOKIE_PASSWORD: '' }))
  assert.equal(run.status, 5, run.output)
  assert.match(run.output, /Set those keys in \.env, then run npm run up again/)
  for (const secret of ['zz-secret-pg', 'zz-secret-one']) assert.equal(run.output.includes(secret), false, 'the output printed a secret value')
})

test('Tiltfile refuses a POSTGRES_PASSWORD with characters outside letters, digits and - . _ ~', { skip: skipNoTilt }, () => {
  const run = tiltfileRun('POSTGRES_PASSWORD=p@ss/w:rd#1%x')
  assert.equal(run.status, 5, run.output)
  assert.match(run.output, /POSTGRES_PASSWORD/)
})

test('Tiltfile refuses an empty POSTGRES_PASSWORD', { skip: skipNoTilt }, () => {
  const run = tiltfileRun('POSTGRES_PASSWORD=')
  assert.equal(run.status, 5, run.output)
  assert.match(run.output, /POSTGRES_PASSWORD/)
})

test('Tiltfile accepts a POSTGRES_PASSWORD made of the safe characters', { skip: skipNoTilt }, () => {
  const run = tiltfileRun('POSTGRES_PASSWORD=Safe-pass_1.2~x')
  assert.equal(run.status, 0, run.output)
})

test('db healthcheck checks TCP on 127.0.0.1, so it does not pass during initdb (socket-only server)', { skip: skipNoDocker }, () => {
  const test = service(stack(), 'db').healthcheck?.test ?? []
  assert.match(test.join(' '), /pg_isready -h 127\.0\.0\.1 -U postgres -d citations_needed/)
})

test('.dockerignore also excludes nested and suffixed env files, such as web/.env.local', () => {
  const ignore = read('.dockerignore')
  assert.match(ignore, /^\*\*\/\.env\.\*$/m)
  assert.match(ignore, /^\.env$/m)
})

// Makes a scratch main checkout with the Tilt files and envText as its .env (null: no .env), and, when worktree is set, a
// git worktree of it. The worktree's .env is worktreeEnvText (null: none; undefined: a copy of the main checkout's .env).
// fn gets the directory Tilt should load (the worktree when worktree is set). The scratch directory is removed after
// fn returns, so one test can run Tilt more than once in the same worktree.
function withScratchCheckout({ worktree = false, envText = envWith({}), worktreeEnvText, dirName = 'main' } = {}, fn) {
  const base = mkdtempSync(path.join(tmpdir(), 'stack-tilt-'))
  try {
    const main = path.join(base, dirName)
    mkdirSync(main)
    copyTiltfileFiles(main)
    if (envText !== null) writeFileSync(path.join(main, '.env'), envText)
    writeFileSync(path.join(main, '.gitignore'), '.env\n')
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
      const ownText = worktreeEnvText === undefined ? envText : worktreeEnvText
      if (ownText !== null) writeFileSync(path.join(dir, '.env'), ownText)
    }
    return fn(dir)
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
}

// Runs tilt alpha tiltfile-result in dir, with extraEnv added to the environment. verbose adds -v, which is how Tilt
// prints warn() lines. Returns the status, stdout, stderr, and stdout plus stderr as output.
function tiltIn(dir, { extraEnv = {}, verbose = false } = {}) {
  const env = { ...process.env, ...extraEnv }
  // APP_IMAGE is removed unless the test sets it, so an APP_IMAGE in the developer's shell cannot change which image a test sees.
  if (!('APP_IMAGE' in extraEnv)) delete env.APP_IMAGE
  const args = ['alpha', 'tiltfile-result', ...(verbose ? ['-v'] : []), '-f', path.join(dir, 'Tiltfile')]
  const result = spawnSync('tilt', args, { cwd: dir, env, encoding: 'utf8' })
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, output: `${result.stdout}${result.stderr}` }
}

// Runs tilt alpha tiltfile-result in a scratch main checkout (or a worktree of it) with exactly envText as .env.
function tiltRun({ worktree = false, envText = envWith({}), verbose = false, dirName = 'main' } = {}) {
  return withScratchCheckout({ worktree, envText, dirName }, (dir) => tiltIn(dir, { verbose }))
}

// Returns each resource's links, command and the app's ServiceYAML from a run that succeeded, as Tilt would show them.
function resultOf(run) {
  assert.equal(run.status, 0, run.output)
  const manifests = JSON.parse(run.stdout).Manifests
  return Object.fromEntries(
    manifests.map((m) => [
      m.Name,
      {
        links: (m.DeployTarget?.Links ?? []).map((link) => `${link.URL.Scheme}://${link.URL.Host}${link.URL.Path}`),
        serviceYAML: m.DeployTarget?.ServiceYAML ?? '',
        cmd: (m.DeployTarget?.UpdateCmdSpec?.args ?? m.DeployTarget?.ServeCmd?.Argv ?? []).join(' '),
        argv: m.DeployTarget?.UpdateCmdSpec?.args ?? m.DeployTarget?.ServeCmd?.Argv ?? [],
        triggerMode: m.TriggerMode,
        // Labels is a map from name to value in the JSON, so only the names are kept.
        labels: Object.keys(m.Labels ?? {}),
        // The image names a compose resource builds and tags, as Tilt resolved them (APP_IMAGE, or compose.yaml's default).
        imageMaps: m.DeployTarget?.Spec?.imageMaps ?? [],
      },
    ]),
  )
}

// Runs tilt alpha tiltfile-result on a scratch main checkout, or on a git worktree of it, and returns resultOf's view.
// The scratch directory is removed before returning.
function tiltResult({ worktree = false, worker = '' } = {}) {
  return resultOf(tiltRun({ worktree, worker }))
}

// The worker ID in an app link, such as https://k3fq0xa9.app.citations-needed.localhost.
function generatedIdFrom(link) {
  const match = /^https:\/\/([a-z][a-z0-9]{7})\.app\.citations-needed\.localhost$/.exec(link)
  assert.ok(match, `the app link must carry a generated worker ID: ${link}`)
  return match[1]
}

function resource(result, name) {
  assert.ok(result[name], `the Tiltfile must define a "${name}" resource`)
  return result[name]
}

test('main checkout: app and portless link to app.citations-needed, storybook to storybook.citations-needed, all https, no port', { skip: skipNoTilt }, () => {
  const r = tiltResult()
  assert.deepEqual(resource(r, 'app').links, ['https://app.citations-needed.localhost'])
  assert.deepEqual(resource(r, 'portless').links, ['https://app.citations-needed.localhost'])
  assert.deepEqual(resource(r, 'storybook').links, ['https://storybook.citations-needed.localhost'])
  assert.match(resource(r, 'portless').cmd, /scripts\/portless-alias\.sh --watch app\.citations-needed$/)
  assert.match(resource(r, 'storybook').cmd, /scripts\/storybook\.sh storybook\.citations-needed$/)
  for (const [name, m] of Object.entries(r)) for (const link of m.links) assert.match(link, /^https:\/\/[^:\/]+$/, `${name} must link over https with no port`)
})

test('main checkout: storybook is auto-started, not auto_init=False', { skip: skipNoTilt }, () => {
  const r = tiltResult()
  assert.equal(resource(r, 'storybook').triggerMode, resource(r, 'app').triggerMode, 'storybook must start with the other resources')
})

test('a worktree gets a generated worker ID, and its names and links use it over https, no port', { skip: skipNoTilt }, () => {
  const r = tiltResult({ worktree: true })
  const id = generatedIdFrom(resource(r, 'app').links[0])
  assert.deepEqual(resource(r, 'app').links, [`https://${id}.app.citations-needed.localhost`])
  assert.deepEqual(resource(r, 'portless').links, [`https://${id}.app.citations-needed.localhost`])
  assert.deepEqual(resource(r, 'storybook').links, [`https://${id}.storybook.citations-needed.localhost`])
  assert.match(resource(r, 'portless').cmd, new RegExp(`--watch ${id}\\.app\\.citations-needed$`))
  assert.match(resource(r, 'storybook').cmd, new RegExp(`storybook\\.sh ${id}\\.storybook\\.citations-needed$`))
  assert.match(resource(r, 'app').serviceYAML, new RegExp(`APP_ORIGIN: https://${id}\\.app\\.citations-needed\\.localhost$`, 'm'))
  for (const [name, m] of Object.entries(r)) for (const link of m.links) assert.match(link, /^https:\/\/[^:\/]+$/, `${name} must link over https with no port`)
})

test('two worktrees get different generated worker IDs', { skip: skipNoTilt }, () => {
  const a = generatedIdFrom(resource(tiltResult({ worktree: true }), 'app').links[0])
  const b = generatedIdFrom(resource(tiltResult({ worktree: true }), 'app').links[0])
  assert.notEqual(a, b)
})

test('a worktree keeps its generated worker ID when Tilt loads it again, and .worker-id holds that ID', { skip: skipNoTilt }, () => {
  withScratchCheckout({ worktree: true }, (dir) => {
    const first = resultOf(tiltIn(dir))
    const id = generatedIdFrom(resource(first, 'app').links[0])
    assert.equal(readFileSync(path.join(dir, '.worker-id'), 'utf8'), `${id}\n`)
    const second = resultOf(tiltIn(dir))
    for (const name of ['app', 'portless', 'storybook']) assert.deepEqual(resource(second, name).links, resource(first, name).links, name)
    assert.equal(readFileSync(path.join(dir, '.worker-id'), 'utf8'), `${id}\n`)
  })
})

test('the environment supplies no name: a variable set to an ID is ignored, and the names use the ID of the worktree', { skip: skipNoTilt }, () => {
  withScratchCheckout({ worktree: true }, (dir) => {
    const r = resultOf(tiltIn(dir, { extraEnv: { WORKER_ID: 'zzzzzzzz' } }))
    const id = generatedIdFrom(resource(r, 'app').links[0])
    assert.notEqual(id, 'zzzzzzzz')
    assert.equal(readFileSync(path.join(dir, '.worker-id'), 'utf8'), `${id}\n`)
  })
})

test('the main checkout gets no worker ID and writes no .worker-id', { skip: skipNoTilt }, () => {
  withScratchCheckout({}, (dir) => {
    const r = resultOf(tiltIn(dir))
    assert.deepEqual(resource(r, 'app').links, ['https://app.citations-needed.localhost'])
    assert.equal(existsSync(path.join(dir, '.worker-id')), false)
  })
})

test('a .worker-id that holds no valid ID fails the load, names .worker-id, and is left as it is', { skip: skipNoTilt }, () => {
  withScratchCheckout({ worktree: true }, (dir) => {
    writeFileSync(path.join(dir, '.worker-id'), 'Abcdefgh\n')
    const run = tiltIn(dir)
    assert.notEqual(run.status, 0, run.output)
    assert.match(run.output, /\.worker-id does not hold a worker ID/)
    assert.equal(readFileSync(path.join(dir, '.worker-id'), 'utf8'), 'Abcdefgh\n')
  })
})

test('the Tiltfile checks the ID the script prints too: a malformed ID from the script fails the load', { skip: skipNoTilt }, () => {
  for (const bad of ['ABCDEFGH', 'abcdefg', 'abc-defg', '1bcdefgh', 'abcdefghi']) {
    withScratchCheckout({ worktree: true }, (dir) => {
      const stub = path.join(dir, 'scripts', 'worker-id.sh')
      writeFileSync(stub, `#!/bin/sh\nprintf '%s\\n' '${bad}'\n`)
      chmodSync(stub, 0o755)
      const run = tiltIn(dir)
      assert.notEqual(run.status, 0, `${bad}\n${run.output}`)
      assert.match(run.output, /must be 8 characters/, bad)
    })
  }
})

test('Tiltfile sets APP_HOST_PORT from app-port.sh, so the app service YAML publishes a host port from 3100 up', { skip: skipNoTilt }, () => {
  // Tilt's ServiceYAML lists each port with host_ip and target, and published only when one is set.
  const yaml = resource(tiltResult(), 'app').serviceYAML
  const published = /published: "?(\d+)"?/.exec(yaml)?.[1]
  assert.ok(published, `the app service YAML has no published port:\n${yaml}`)
  assert.ok(Number(published) >= 3100, `published ${published} is below APP_PORT_START's default of 3100`)
})

test('README and the portless-alias.sh header no longer say a random port needs a manual re-run', () => {
  assert.doesNotMatch(read('README.md'), /trigger the `portless` resource again/)
  assert.doesNotMatch(read('scripts/portless-alias.sh'), /does not rerun/)
})

// The image a worktree's app and migrate build and tag: citations-needed-<worker ID>.
const worktreeImage = (id) => `citations-needed-${id}`

test('a worktree names its app and migrate images citations-needed-<ID>, so its build never tags the shared citations-needed image', { skip: skipNoTilt }, () => {
  withScratchCheckout({ worktree: true }, (dir) => {
    const first = resultOf(tiltIn(dir))
    const id = generatedIdFrom(resource(first, 'app').links[0])
    assert.deepEqual(resource(first, 'app').imageMaps, [worktreeImage(id)])
    assert.deepEqual(resource(first, 'migrate').imageMaps, [worktreeImage(id)])
    const second = resultOf(tiltIn(dir))
    assert.deepEqual(resource(second, 'app').imageMaps, [worktreeImage(id)], 'the name stays the same when Tilt loads the worktree again')
    assert.deepEqual(resource(second, 'migrate').imageMaps, [worktreeImage(id)])
  })
})

test('a worktree image name wins over an APP_IMAGE copied into its .env from another checkout', { skip: skipNoTilt }, () => {
  withScratchCheckout({ worktree: true, envText: envWith({}) + 'APP_IMAGE=citations-needed-copied\n' }, (dir) => {
    const r = resultOf(tiltIn(dir))
    const id = generatedIdFrom(resource(r, 'app').links[0])
    assert.deepEqual(resource(r, 'app').imageMaps, [worktreeImage(id)])
    assert.deepEqual(resource(r, 'migrate').imageMaps, [worktreeImage(id)])
  })
})

test('a worktree image name also wins over APP_IMAGE set in the shell', { skip: skipNoTilt }, () => {
  withScratchCheckout({ worktree: true }, (dir) => {
    const r = resultOf(tiltIn(dir, { extraEnv: { APP_IMAGE: 'citations-needed' } }))
    const id = generatedIdFrom(resource(r, 'app').links[0])
    assert.deepEqual(resource(r, 'app').imageMaps, [worktreeImage(id)])
    assert.deepEqual(resource(r, 'migrate').imageMaps, [worktreeImage(id)])
  })
})

test('main checkout: the image is the shared citations-needed name, or the APP_IMAGE in its own .env, as before', { skip: skipNoTilt }, () => {
  const shared = resultOf(tiltRun({ envText: envWith({}) }))
  assert.deepEqual(resource(shared, 'app').imageMaps, ['citations-needed'])
  assert.deepEqual(resource(shared, 'migrate').imageMaps, ['citations-needed'])
  const own = resultOf(tiltRun({ envText: envWith({}) + 'APP_IMAGE=citations-needed-mainown\n' }))
  assert.deepEqual(resource(own, 'app').imageMaps, ['citations-needed-mainown'])
  assert.deepEqual(resource(own, 'migrate').imageMaps, ['citations-needed-mainown'])
})

test('Compose takes APP_IMAGE from the shell over .env, and from .env when the shell has none (the rule the Tiltfile relies on)', { skip: skipNoDocker }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'stack-precedence-'))
  try {
    for (const file of ['compose.yaml', 'Dockerfile']) copyFileSync(path.join(root, file), path.join(dir, file))
    writeFileSync(path.join(dir, '.env'), envWith({}) + 'APP_IMAGE=citations-needed-fromenv\n')
    const imagesWith = (extraEnv) => {
      const env = { ...process.env, ...extraEnv }
      if (!('APP_IMAGE' in extraEnv)) delete env.APP_IMAGE
      const result = spawnSync('docker', ['compose', '-f', 'compose.yaml', 'config', '--format', 'json'], { cwd: dir, encoding: 'utf8', env })
      assert.equal(result.status, 0, result.stderr)
      const cfg = JSON.parse(result.stdout)
      return ['app', 'migrate'].map((name) => service(cfg, name).image)
    }
    assert.deepEqual(imagesWith({}), ['citations-needed-fromenv', 'citations-needed-fromenv'])
    assert.deepEqual(imagesWith({ APP_IMAGE: 'citations-needed-zzzzzzzz' }), ['citations-needed-zzzzzzzz', 'citations-needed-zzzzzzzz'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// A main checkout .env for the worktree .env tests. The sentinel values are made up and named so a failure can show which one leaked.
// The decoy keys (model, Scaleway, backup, image, origin) must never reach a worktree's .env.
const MAIN_ENV_FOR_COPY = [
  'POSTGRES_PASSWORD=zz-main-postgres-not-copied',
  'WORKOS_CLIENT_ID=zz-sentinel-client',
  'WORKOS_API_KEY=sk_test_zz-sentinel-api-key',
  'WORKOS_COOKIE_PASSWORD=zz-main-cookie-not-copied',
  'SEED_WORKOS_USER_ID=zz-sentinel-seed',
  'OPENALEX_MAILTO=zz-sentinel-mailto@example.invalid',
  'APP_ORIGIN=http://localhost:5173',
  'PORTLESS_ORIGIN=zz-decoy-origin',
  'APP_IMAGE=zz-decoy-image',
  'ANTHROPIC_API_KEY=zz-decoy-anthropic',
  'SCW_SECRET_KEY=zz-decoy-scw',
  'BACKUP_BUCKET=zz-decoy-bucket',
].join('\n') + '\n'

// The key names in a .env's text, sorted. Comment lines are not keys.
const envKeys = (text) => [...text.matchAll(/^([A-Za-z_][A-Za-z0-9_]*)=/gm)].map((m) => m[1]).sort()

// A directory holding a docker that answers "docker volume ls" with the given shell lines and passes every other call to the
// real docker. Put it first on PATH to test the Tiltfile's worktree .env guard without touching the real volumes.
function fakeDockerDir(volumeLsBody) {
  const bin = mkdtempSync(path.join(tmpdir(), 'stack-docker-'))
  const real = spawnSync('sh', ['-c', 'command -v docker'], { encoding: 'utf8' }).stdout.trim()
  writeFileSync(
    path.join(bin, 'docker'),
    `#!/bin/sh\nif [ "$1" = volume ] && [ "$2" = ls ]; then\n${volumeLsBody}\nfi\nexec '${real}' "$@"\n`,
    { mode: 0o755 },
  )
  return bin
}

const skipNoTiltOrDocker = skipNoTilt || skipNoDocker

test('a worktree with no .env gets one before Tilt reads it: only the allowlisted keys from the main checkout, and two generated passwords', { skip: skipNoTilt }, () => {
  withScratchCheckout({ worktree: true, envText: MAIN_ENV_FOR_COPY, worktreeEnvText: null }, (dir) => {
    const run = tiltIn(dir)
    assert.equal(run.status, 0, run.output)
    const file = path.join(dir, '.env')
    const text = readFileSync(file, 'utf8')
    assert.deepEqual(envKeys(text), ['OPENALEX_MAILTO', 'POSTGRES_PASSWORD', 'SEED_WORKOS_USER_ID', 'WORKOS_API_KEY', 'WORKOS_CLIENT_ID', 'WORKOS_COOKIE_PASSWORD'])
    assert.equal(statSync(file).mode & 0o777, 0o600, 'the new .env must be mode 600')
    assert.ok(/^POSTGRES_PASSWORD=[0-9a-f]{48}$/m.test(text), 'POSTGRES_PASSWORD is generated, 48 hex digits')
    assert.ok(/^WORKOS_COOKIE_PASSWORD=[0-9a-f]{64}$/m.test(text), 'WORKOS_COOKIE_PASSWORD is generated, 64 hex digits')
    assert.ok(/^WORKOS_API_KEY=sk_test_zz-sentinel-api-key$/m.test(text), 'WORKOS_API_KEY is copied from the main checkout')
    assert.ok(/^WORKOS_CLIENT_ID=zz-sentinel-client$/m.test(text), 'WORKOS_CLIENT_ID is copied from the main checkout')
    for (const key of ['ANTHROPIC_API_KEY', 'SCW_SECRET_KEY', 'BACKUP_BUCKET', 'APP_IMAGE', 'APP_ORIGIN', 'PORTLESS_ORIGIN']) {
      assert.equal(envKeys(text).includes(key), false, `${key} must not be copied into a worktree .env`)
    }
    assert.equal(text.includes('zz-decoy'), false, 'a decoy value from the main checkout was copied')
    assert.deepEqual(readdirSync(dir).filter((name) => name.startsWith('.env.new.')), [], 'no temporary file is left behind')
    // Nothing Tilt prints to stderr may carry a secret: the generated passwords, or the copied WorkOS values. stdout is
    // the manifest JSON, which holds each service's resolved environment as it always has, so it is not checked here.
    const secrets = [
      ['POSTGRES_PASSWORD', /^POSTGRES_PASSWORD=(.*)$/m],
      ['WORKOS_COOKIE_PASSWORD', /^WORKOS_COOKIE_PASSWORD=(.*)$/m],
      ['WORKOS_API_KEY', /^WORKOS_API_KEY=(.*)$/m],
      ['WORKOS_CLIENT_ID', /^WORKOS_CLIENT_ID=(.*)$/m],
    ].map(([name, re]) => [name, re.exec(text)[1]])
    for (const [name, secret] of secrets) {
      assert.equal(run.stderr.includes(secret), false, `stderr printed the value of ${name}`)
    }
  })
})

test('an existing .env in a worktree is never changed, and Tilt reads it as it is', { skip: skipNoTilt }, () => {
  const own = envWith({ WORKOS_COOKIE_PASSWORD: 'zz-own-cookie-0123456789abcdef0123456789' }) + 'ZZ_OWN=kept\n'
  withScratchCheckout({ worktree: true, envText: MAIN_ENV_FOR_COPY, worktreeEnvText: own }, (dir) => {
    const run = tiltIn(dir)
    assert.equal(run.status, 0, run.output)
    assert.ok(readFileSync(path.join(dir, '.env'), 'utf8') === own, 'the existing .env must not change')
    assert.deepEqual(readdirSync(dir).filter((name) => name.startsWith('.env.new.')), [], 'no temporary file is left behind')
  })
})

test('the main checkout is never given a .env: with none, the load names the missing keys and creates nothing', { skip: skipNoTilt }, () => {
  withScratchCheckout({ envText: null }, (dir) => {
    const run = tiltIn(dir)
    assert.equal(run.status, 5, run.output)
    assert.match(run.output, /Missing or empty in \.env: POSTGRES_PASSWORD, WORKOS_CLIENT_ID, WORKOS_API_KEY, WORKOS_COOKIE_PASSWORD/)
    assert.equal(existsSync(path.join(dir, '.env')), false, 'the main checkout must not get a .env')
  })
})

test('a worktree with no .env and no main .env stops the load, names the WorkOS keys, and creates nothing', { skip: skipNoTilt }, () => {
  withScratchCheckout({ worktree: true, envText: null, worktreeEnvText: null }, (dir) => {
    const run = tiltIn(dir)
    assert.notEqual(run.status, 0, run.output)
    assert.match(run.output, /The main checkout has no \.env, so this worktree cannot take WORKOS_CLIENT_ID or WORKOS_API_KEY/)
    assert.equal(existsSync(path.join(dir, '.env')), false)
  })
})

test('a main .env without WORKOS_API_KEY stops the load and names only that key; no value is printed', { skip: skipNoTilt }, () => {
  const envText = MAIN_ENV_FOR_COPY.replace(/^WORKOS_API_KEY=.*$/m, 'WORKOS_API_KEY=')
  withScratchCheckout({ worktree: true, envText, worktreeEnvText: null }, (dir) => {
    const run = tiltIn(dir)
    assert.notEqual(run.status, 0, run.output)
    assert.match(run.output, /The main checkout's \.env does not set WORKOS_API_KEY\./)
    for (const secret of ['zz-sentinel-client', 'zz-sentinel-seed', 'zz-decoy-anthropic']) {
      assert.equal(run.output.includes(secret), false, 'the output printed a value from the main .env')
    }
    assert.equal(existsSync(path.join(dir, '.env')), false)
  })
})

test('a worktree with no .env and a pgdata volume stops the load, names the volume, and creates no .env', { skip: skipNoTiltOrDocker }, () => {
  const bin = fakeDockerDir('printf "worker_pgdata\\n"\nexit 0')
  try {
    withScratchCheckout({ worktree: true, envText: MAIN_ENV_FOR_COPY, worktreeEnvText: null }, (dir) => {
      const run = tiltIn(dir, { extraEnv: { PATH: `${bin}${path.delimiter}${process.env.PATH}` } })
      assert.notEqual(run.status, 0, run.output)
      assert.match(run.output, /worker_pgdata/)
      assert.match(run.output, /Nothing was created or changed/)
      assert.equal(existsSync(path.join(dir, '.env')), false, 'a .env must not be made beside existing data')
    })
  } finally {
    rmSync(bin, { recursive: true, force: true })
  }
})

test('a worktree with no .env stops the load when its volumes cannot be listed, and creates no .env', { skip: skipNoTiltOrDocker }, () => {
  const bin = fakeDockerDir('echo "daemon unreachable" >&2\nexit 1')
  try {
    withScratchCheckout({ worktree: true, envText: MAIN_ENV_FOR_COPY, worktreeEnvText: null }, (dir) => {
      const run = tiltIn(dir, { extraEnv: { PATH: `${bin}${path.delimiter}${process.env.PATH}` } })
      assert.notEqual(run.status, 0, run.output)
      assert.match(run.output, /could not be listed/)
      assert.equal(existsSync(path.join(dir, '.env')), false)
    })
  } finally {
    rmSync(bin, { recursive: true, force: true })
  }
})

test('a worktree with no .env is not given a live WorkOS key: Tilt stops, names the key, creates no .env, and no part of the value is printed', { skip: skipNoTilt }, () => {
  const envText = MAIN_ENV_FOR_COPY.replace(/^WORKOS_API_KEY=.*$/m, 'WORKOS_API_KEY=sk_live_zz-sentinel-tilt-live-body')
  withScratchCheckout({ worktree: true, envText, worktreeEnvText: null }, (dir) => {
    const run = tiltIn(dir)
    assert.notEqual(run.status, 0, run.output)
    assert.match(run.output, /WORKOS_API_KEY in the main checkout's \.env is not a test key, so it was not copied/)
    assert.equal(run.output.includes('zz-sentinel-tilt-live-body'), false, 'part of the value reached the output')
    assert.equal(run.output.includes('sk_live'), false, 'the live prefix reached the output')
    assert.equal(existsSync(path.join(dir, '.env')), false, 'no .env is left behind')
  })
})

test('a worktree with no .env takes a quoted test key as one checked value, and Tilt loads', { skip: skipNoTilt }, () => {
  const envText = MAIN_ENV_FOR_COPY.replace(/^WORKOS_API_KEY=.*$/m, 'WORKOS_API_KEY="sk_test_zz-sentinel-tilt-test-body"')
  withScratchCheckout({ worktree: true, envText, worktreeEnvText: null }, (dir) => {
    const run = tiltIn(dir)
    assert.equal(run.status, 0, run.output)
    assert.ok(readFileSync(path.join(dir, '.env'), 'utf8').split('\n').includes('WORKOS_API_KEY=sk_test_zz-sentinel-tilt-test-body'))
  })
})

// The recovery the volume refusal names, run for real. A stopped container holds the volume, so the volume cannot be removed
// first. The test runs the two commands exactly as the refusal gives them, then checks that the next run makes the .env.
const hasBusybox = !skipNoDocker && spawnSync('docker', ['image', 'inspect', 'busybox'], { encoding: 'utf8' }).status === 0
const skipNoBusybox = hasBusybox ? false : 'docker or the busybox image is not available locally'
// The real-docker volume tests. A scratch main checkout and a worktree named for the project, so the worktree's .env is missing
// and the run checks its volumes. The project's pgdata volume and its stopped container are made as compose would leave them.
const dockerCli = (args) => spawnSync('docker', args, { encoding: 'utf8' })
const randomProject = (prefix) => `${prefix}${Math.random().toString(36).slice(2, 10)}`
function projectScratch(base, project) {
  const main = path.join(base, 'main')
  mkdirSync(path.join(main, 'scripts'), { recursive: true })
  copyFileSync(path.join(root, '.gitignore'), path.join(main, '.gitignore'))
  copyFileSync(path.join(root, 'scripts/worktree-env.mjs'), path.join(main, 'scripts/worktree-env.mjs'))
  writeFileSync(path.join(main, '.env'), 'POSTGRES_PASSWORD=zz-main-pg\nWORKOS_CLIENT_ID=client_zz\nWORKOS_API_KEY=sk_test_zz-project-key\nWORKOS_COOKIE_PASSWORD=zz-main-cookie-0123456789abcdef0123456789\n')
  const git = (cwd, args) => {
    const r = spawnSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args], { cwd, encoding: 'utf8' })
    assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`)
  }
  git(main, ['init', '-q'])
  git(main, ['add', '-A'])
  git(main, ['commit', '-qm', 'scratch'])
  const wt = path.join(base, project)
  git(main, ['worktree', 'add', '-q', wt, '-b', `scratch-${project}`])
  return wt
}
const makeEnv = (wt) => spawnSync(process.execPath, [path.join(wt, 'scripts/worktree-env.mjs'), '--create'], { cwd: wt, encoding: 'utf8' })
// workingDir, when given, is the checkout label Compose writes on its containers. Without it the container has no checkout label.
function leaveProjectData(project, { workingDir } = {}) {
  const made = dockerCli(['volume', 'create', '--label', `com.docker.compose.project=${project}`, '--label', 'com.docker.compose.volume=pgdata', `${project}_pgdata`])
  assert.equal(made.status, 0, made.stderr)
  const label = workingDir ? ['--label', `com.docker.compose.project.working_dir=${workingDir}`] : []
  const ran = dockerCli(['create', '--name', `${project}-db-1`, '--label', `com.docker.compose.project=${project}`, ...label, '-v', `${project}_pgdata:/data`, 'busybox', 'true'])
  assert.equal(ran.status, 0, ran.stderr)
}
function removeProjectData(project) {
  dockerCli(['rm', '-f', `${project}-db-1`])
  dockerCli(['volume', 'rm', `${project}_pgdata`])
}

test('the recovery the volume refusal names works as written: its two commands remove the stopped container and the volume, and the next run makes the .env', { skip: skipNoBusybox }, () => {
  const base = mkdtempSync(path.join(tmpdir(), 'stack-recover-'))
  const project = randomProject('wtrecover')
  try {
    const wt = projectScratch(base, project)
    leaveProjectData(project, { workingDir: realpathSync(wt) })
    assert.notEqual(dockerCli(['volume', 'rm', `${project}_pgdata`]).status, 0, 'docker refuses to remove a volume that a stopped container uses')

    const refused = makeEnv(wt)
    assert.equal(refused.status, 1, refused.stderr)
    const containerCommand = /docker ps -aq --filter label=com\.docker\.compose\.project=[a-z0-9_-]+ \| xargs -r docker rm -f/.exec(refused.stderr)?.[0]
    const volumeCommand = /docker volume rm ([a-z0-9_-]+)/.exec(refused.stderr)?.[0]
    assert.ok(containerCommand, 'the refusal names the container command')
    assert.equal(volumeCommand, `docker volume rm ${project}_pgdata`, 'the refusal names this project\'s volume')

    assert.equal(spawnSync('sh', ['-c', containerCommand], { encoding: 'utf8' }).status, 0, 'the container command runs')
    assert.equal(spawnSync('sh', ['-c', volumeCommand], { encoding: 'utf8' }).status, 0, 'the volume command runs')
    assert.notEqual(dockerCli(['container', 'inspect', `${project}-db-1`]).status, 0, 'the container is gone')
    assert.notEqual(dockerCli(['volume', 'inspect', `${project}_pgdata`]).status, 0, 'the volume is gone')

    const made = makeEnv(wt)
    assert.equal(made.status, 0, made.stderr)
    assert.ok(existsSync(path.join(wt, '.env')), 'the next run makes the .env')
  } finally {
    removeProjectData(project)
    rmSync(base, { recursive: true, force: true })
  }
})

test('a volume whose container belongs to another checkout is not removed: the refusal names that checkout, gives no removal command, and both stay', { skip: skipNoBusybox }, () => {
  const base = mkdtempSync(path.join(tmpdir(), 'stack-owner-'))
  const project = randomProject('wtowner')
  try {
    const wt = projectScratch(base, project)
    const elsewhere = path.join(base, 'elsewhere', project)
    leaveProjectData(project, { workingDir: elsewhere })

    const refused = makeEnv(wt)
    assert.equal(refused.status, 1, refused.stderr)
    assert.ok(refused.stderr.includes(`in ${elsewhere}`), 'the refusal names the other checkout')
    assert.doesNotMatch(refused.stderr, /xargs -r docker rm -f|docker volume rm/, 'no removal command is given')
    assert.equal(existsSync(path.join(wt, '.env')), false, 'no .env is made beside another checkout\'s data')
    assert.equal(dockerCli(['container', 'inspect', `${project}-db-1`]).status, 0, 'the other checkout\'s container is still there')
    assert.equal(dockerCli(['volume', 'inspect', `${project}_pgdata`]).status, 0, 'the other checkout\'s volume is still there')
  } finally {
    removeProjectData(project)
    rmSync(base, { recursive: true, force: true })
  }
})

test('a volume whose container has no checkout label is not removed: the refusal says so, gives no removal command, and both stay', { skip: skipNoBusybox }, () => {
  const base = mkdtempSync(path.join(tmpdir(), 'stack-unlabelled-'))
  const project = randomProject('wtunlab')
  try {
    const wt = projectScratch(base, project)
    leaveProjectData(project)

    const refused = makeEnv(wt)
    assert.equal(refused.status, 1, refused.stderr)
    assert.match(refused.stderr, /has no checkout label, so the checkout that made the volume is unknown/)
    assert.doesNotMatch(refused.stderr, /xargs -r docker rm -f|docker volume rm/, 'no removal command is given')
    assert.equal(existsSync(path.join(wt, '.env')), false)
    assert.equal(dockerCli(['container', 'inspect', `${project}-db-1`]).status, 0, 'the container is still there')
    assert.equal(dockerCli(['volume', 'inspect', `${project}_pgdata`]).status, 0, 'the volume is still there')
  } finally {
    removeProjectData(project)
    rmSync(base, { recursive: true, force: true })
  }
})

test('testKeyValue agrees with docker compose on every .env form it accepts, and accepts no form Compose reads differently', { skip: skipNoDocker }, () => {
  const key = 'sk_test_zz-parity-key'
  const forms = [
    `WORKOS_API_KEY=${key}`,
    `WORKOS_API_KEY="${key}"`,
    `WORKOS_API_KEY='${key}'`,
    `export WORKOS_API_KEY=${key}`,
    `export WORKOS_API_KEY="${key}"`,
    `WORKOS_API_KEY=${key} # a comment`,
    `WORKOS_API_KEY="${key}" # a comment`,
    `WORKOS_API_KEY="${key}"#no-space`,
    `WORKOS_API_KEY=   ${key}   `,
    `WORKOS_API_KEY = ${key}`,
    `WORKOS_API_KEY=sk_live_zz-parity-earlier\nWORKOS_API_KEY=${key}`,
    `WORKOS_API_KEY=${key}\nWORKOS_API_KEY=sk_live_zz-parity-later`,
    `WORKOS_API_KEY="${key}" sk_live_zz-parity-trailing`,
    `WORKOS_API_KEY=${key} sk_live_zz-parity-spaced`,
    `WORKOS_API_KEY=${key}#sk_live_zz-parity-hash`,
    `WORKOS_API_KEY=${key}\t# sk_live_zz-parity-tab`,
    `WORKOS_API_KEY=sk_test_zz$parity`,
    `WORKOS_API_KEY="sk_test_zz-parity\\"x"`,
    `WORKOS_API_KEY="${key}`,
    `WORKOS_API_KEY=sk_live_zz-parity-live`,
    `WORKOS_API_KEY=""`,
  ]
  const dir = mkdtempSync(path.join(tmpdir(), 'stack-parity-'))
  try {
    writeFileSync(path.join(dir, 'compose.yml'), 'name: parity\nservices:\n  probe:\n    image: example.invalid/probe\n    environment:\n      K: ${WORKOS_API_KEY-UNSET}\n')
    let accepted = 0
    forms.forEach((text, index) => {
      const envFile = path.join(dir, 'probe.env')
      writeFileSync(envFile, `${text}\n`)
      const result = spawnSync('docker', ['compose', '-f', path.join(dir, 'compose.yml'), '--env-file', envFile, 'config', '--format', 'json'], { encoding: 'utf8' })
      const composeValue = result.status === 0 ? JSON.parse(result.stdout).services.probe.environment.K : null
      const ours = testKeyValue(parseEnv(text).get('WORKOS_API_KEY'))
      if (ours !== null) {
        accepted += 1
        assert.equal(ours, composeValue, `form ${index} is accepted, but Compose reads it differently`)
      }
    })
    assert.equal(accepted, 12, 'the reader accepts the twelve forms that name a test key as their last value')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('APP_ORIGIN is not needed in .env under Tilt: the app still gets its checkout origin', { skip: skipNoTilt }, () => {
  const r = resultOf(tiltRun({ envText: envWith({}) }))
  assert.match(resource(r, 'app').serviceYAML, /APP_ORIGIN: https:\/\/app\.citations-needed\.localhost$/m)
})

test('the worker-services skill and README have no APP_IMAGE step, name a worktree image by its ID, and clean it up that way', () => {
  const skill = read('.claude/skills/worker-services/SKILL.md')
  const readme = read('README.md')
  assert.doesNotMatch(skill, /APP_IMAGE/)
  // The README may say APP_IMAGE is not copied into a worktree's .env; it must not tell a worker to set it.
  assert.doesNotMatch(readme, /APP_IMAGE=|(?:set|add|put|write)\s+`?APP_IMAGE/i)
  assert.doesNotMatch(skill, /citations-needed-<directory name>/)
  assert.match(skill, /docker image rm "citations-needed-\$\(scripts\/worker-id\.sh\)"/)
  assert.match(readme, /docker build -t citations-needed-\$\(scripts\/worker-id\.sh\) \./)
})

test('the skill and README make no hand-made .env for a worktree, say every new worktree gets the WorkOS key, and quote the refusals the script prints', () => {
  const skill = read('.claude/skills/worker-services/SKILL.md')
  const readme = read('README.md')
  const script = read('scripts/worktree-env.mjs')
  assert.doesNotMatch(skill, /Otherwise create it from `\.env\.example`/)
  assert.doesNotMatch(skill, /openssl rand/, 'the skill must not tell a worker to generate .env values by hand')
  assert.doesNotMatch(readme, /Create one from `\.env\.example` with the keys the stack needs/)
  assert.doesNotMatch(readme, /A worktree that inky did not create gets no `\.env`/)
  for (const doc of [skill, readme]) {
    assert.match(doc, /receives the main checkout's WorkOS API key when it is a test key/)
    assert.match(doc, /`sk_test_`/)
    assert.match(doc, /write this worktree's `?\.env`? yourself/)
    assert.match(doc, /`npm run up` makes/)
  }
  // The recovery for a volume left beside a missing .env: the containers go first, and neither command needs .env.
  for (const doc of [skill, readme]) {
    assert.match(doc, /docker ps -aq --filter label=com\.docker\.compose\.project=<project> \| xargs -r docker rm -f/, 'the containers are removed before the volume')
    assert.match(doc, /docker volume rm <project>_pgdata/)
  }
  assert.doesNotMatch(skill, /Never run `docker volume rm` by name/)
  assert.ok(script.includes('xargs -r docker rm -f'), 'the script names the same container command')
  assert.ok(script.includes('Neither command needs .env'), 'the script says the recovery needs no .env')
  // The owner check before any removal: the same working_dir label db-reset.sh reads, and the rule on what to do with it.
  for (const doc of [skill, readme]) {
    assert.ok(doc.includes('--format \'{{.Label "com.docker.compose.project.working_dir"}}\''), 'the owner check reads the checkout label')
    assert.match(doc, /Every printed line must equal this worktree's directory/)
    assert.match(doc, /tell the owner/i)
    assert.match(doc, /another checkout|other checkout|another directory/, 'the owner check names the case of another checkout')
  }
  // The check runs while the containers still exist, so it comes before tilt down, which removes them. The volume goes after.
  assert.match(skill, /do not run `tilt down`, and do not run any removal below/)
  assert.ok(skill.includes('**Owner check, before `tilt down`**'), 'the skill names the check before tilt down')
  assert.ok(skill.indexOf('Owner check, before `tilt down`') < skill.indexOf('`TILT_PORT=<port> tilt down`'), 'the owner check comes before tilt down')
  assert.ok(skill.indexOf('`TILT_PORT=<port> tilt down`') < skill.indexOf('docker volume rm <project>_pgdata'), 'the volume is removed after tilt down')
  assert.match(readme, /first run the owner check under \[Worker worktrees and \.env\]/)
  assert.ok(readme.indexOf('first run the owner check') < readme.indexOf('`tilt down` stops the stack'), 'the README runs the check before tilt down')
  assert.match(readme, /run it only after the owner check in item 3 has passed/)
  assert.ok(script.includes('Containers on this volume were made from another checkout, in'), 'the script names the other checkout')
  // The messages the skill quotes must be the ones the script and the Tiltfile print.
  for (const message of [
    "WORKOS_API_KEY in the main checkout's .env is not a test key, so it was not copied",
    'The main checkout has no .env, so this worktree cannot take',
    "The main checkout's .env does not set",
    'its database volume',
    "This worktree's Docker volumes could not be listed",
    "This worktree's containers could not be listed",
    'Containers on this volume were made from another checkout',
    'has no checkout label, so the checkout that made the volume is unknown',
    'No container shows which checkout made this volume',
  ]) {
    assert.ok(skill.includes(message), `the skill must quote: ${message}`)
    assert.ok(script.includes(message), `the script must print: ${message}`)
  }
  assert.ok(read('Tiltfile').includes('Set those keys in .env, then run npm run up again'), 'the Tiltfile message the skill quotes')
  assert.ok(skill.includes('Set those keys in `.env`, then `npm run up` again'))
})

// Resolves compose.yaml with the production overlay in a scratch copy and the placeholder .env.
// The Caddyfile and the backup/ build context are copied too, so their paths resolve as on the host.
// envText replaces the placeholder .env; shellEnv is added to the environment compose runs in.
function prodConfig({ envText, shellEnv = {} } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'stack-config-'))
  try {
    for (const file of ['compose.yaml', 'compose.prod.yaml', 'Dockerfile', 'Caddyfile']) copyFileSync(path.join(root, file), path.join(dir, file))
    cpSync(path.join(root, 'backup'), path.join(dir, 'backup'), { recursive: true })
    writeFileSync(path.join(dir, '.env'), envText ?? read('.env.example'))
    const args = ['-f', 'compose.yaml', '-f', 'compose.prod.yaml']
    const result = spawnSync('docker', ['compose', ...args, 'config', '--format', 'json'], { cwd: dir, encoding: 'utf8', env: { ...process.env, ...shellEnv } })
    assert.equal(result.status, 0, result.stderr)
    return JSON.parse(result.stdout)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// "host_ip:published:target" for each port; an empty host_ip means all interfaces.
const portsOf = (svc) => (svc.ports ?? []).map((p) => `${p.host_ip ?? ''}:${p.published}:${p.target}`)

test('compose.prod.yaml adds caddy and backup to db, migrate and app', { skip: skipNoDocker }, () => {
  const cfg = prodConfig()
  for (const name of ['db', 'migrate', 'app', 'caddy', 'backup']) service(cfg, name)
})

test('only caddy publishes on all interfaces, on 80 and 443; app stays on loopback; db, migrate and backup publish nothing', { skip: skipNoDocker }, () => {
  const cfg = prodConfig()
  assert.deepEqual(portsOf(service(cfg, 'caddy')), [':80:80', ':443:443'])
  // app keeps the loopback-only publish that portless uses; its host port is random, and it is never on 0.0.0.0.
  const appPorts = service(cfg, 'app').ports ?? []
  assert.equal(appPorts.length, 1)
  assert.equal(appPorts[0].host_ip, '127.0.0.1')
  assert.equal(appPorts[0].target, 3000)
  for (const name of ['db', 'migrate', 'backup']) assert.deepEqual(portsOf(service(cfg, name)), [], name)
})

test('caddy uses caddy:2-alpine, reads SITE_ADDRESS, mounts the Caddyfile read-only, keeps data in named volumes and waits for app', { skip: skipNoDocker }, () => {
  const cfg = prodConfig()
  const caddy = service(cfg, 'caddy')
  assert.equal(caddy.image, 'caddy:2-alpine')
  assert.ok(Object.hasOwn(caddy.environment ?? {}, 'SITE_ADDRESS'), 'caddy must get SITE_ADDRESS')
  const volumes = caddy.volumes ?? []
  const mount = volumes.find((v) => v.target === '/etc/caddy/Caddyfile')
  assert.ok(mount && String(mount.source).endsWith('/Caddyfile') && mount.read_only === true, 'Caddyfile must be mounted read-only')
  assert.ok(volumes.some((v) => v.type === 'volume' && v.source === 'caddy_data' && v.target === '/data'), 'caddy_data at /data')
  assert.ok(volumes.some((v) => v.type === 'volume' && v.source === 'caddy_config' && v.target === '/config'), 'caddy_config at /config')
  assert.ok(Object.hasOwn(cfg.volumes ?? {}, 'caddy_data') && Object.hasOwn(cfg.volumes ?? {}, 'caddy_config'), 'top-level caddy volumes')
  assert.ok(caddy.depends_on?.app, 'caddy must wait for app')
})

test('Caddyfile reverse-proxies the SITE_ADDRESS site to app:3000', () => {
  assert.match(read('Caddyfile'), /^\{\$SITE_ADDRESS\} \{\n\s+reverse_proxy app:3000\n\}\n?$/)
})

test('the Caddyfile validates with caddy validate', { skip: skipNoDocker }, () => {
  const result = spawnSync(
    'docker',
    ['run', '--rm', '-e', 'SITE_ADDRESS=example.com', '-v', `${path.join(root, 'Caddyfile')}:/etc/caddy/Caddyfile:ro`, 'caddy:2-alpine', 'caddy', 'validate', '--config', '/etc/caddy/Caddyfile'],
    { encoding: 'utf8' },
  )
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`)
})

test('backup waits for a healthy db, takes the same DATABASE_URL as migrate, runs nightly.sh, restarts unless stopped and publishes no port', { skip: skipNoDocker }, () => {
  const cfg = prodConfig()
  const backup = service(cfg, 'backup')
  assert.equal(backup.depends_on?.db?.condition, 'service_healthy')
  assert.equal(backup.environment?.DATABASE_URL, service(cfg, 'migrate').environment?.DATABASE_URL)
  assert.deepEqual(backup.command, ['/usr/local/bin/nightly.sh'])
  assert.equal(backup.restart, 'unless-stopped')
  assert.ok(String(backup.build?.context).endsWith('/backup'), 'backup builds from ./backup')
  assert.deepEqual(portsOf(backup), [])
  for (const key of ['BACKUP_BUCKET', 'BACKUP_REGION', 'BACKUP_RETENTION_DAYS', 'SCW_ACCESS_KEY', 'SCW_SECRET_KEY']) {
    assert.ok(Object.hasOwn(backup.environment ?? {}, key), `backup must get ${key}`)
  }
})

test('production app gets APP_ORIGIN from SITE_ADDRESS over https, so the session cookie is Secure', { skip: skipNoDocker }, () => {
  const env = service(prodConfig(), 'app').environment ?? {}
  assert.equal(env.APP_ORIGIN, 'https://example.com')
})

test('production ignores an http APP_ORIGIN in .env and a PORTLESS_ORIGIN in the shell', { skip: skipNoDocker }, () => {
  const envText = read('.env.example').replace(/^APP_ORIGIN=.*$/m, 'APP_ORIGIN=http://citations-needed.localhost')
  const cfg = prodConfig({ envText, shellEnv: { PORTLESS_ORIGIN: 'http://citations-needed.localhost' } })
  assert.equal(service(cfg, 'app').environment?.APP_ORIGIN, 'https://example.com')
})

test('backup gets POSTGRES_DB=citations_needed, so the live-name guard in restore.sh does not rely on its default', { skip: skipNoDocker }, () => {
  assert.equal(service(prodConfig(), 'backup').environment?.POSTGRES_DB, 'citations_needed')
})

test('compose.prod.yaml has no literal password in any DATABASE_URL or POSTGRES_PASSWORD value', () => {
  const text = read('compose.prod.yaml')
  assert.doesNotMatch(text, /^\s*POSTGRES_PASSWORD:\s*(?!\$\{)\S/m)
  assert.doesNotMatch(text, /postgres:postgres/)
  assert.doesNotMatch(text, /postgres:(?!\$\{)[^@\s"']+@/)
})

test('compose.prod.yaml reads the backup, Scaleway and site values with ${NAME:?} so a missing one stops compose', () => {
  const text = read('compose.prod.yaml')
  for (const name of ['SITE_ADDRESS', 'BACKUP_BUCKET', 'BACKUP_REGION', 'BACKUP_RETENTION_DAYS', 'SCW_ACCESS_KEY', 'SCW_SECRET_KEY']) {
    assert.match(text, new RegExp(`\\$\\{${name}:\\?`), name)
  }
})

test('the scratch directories these tests create are removed', () => {
  const leaked = readdirSync(tmpdir()).filter((name) => /^stack-(config|tilt)-/.test(name) && !scratchBefore.has(name))
  assert.deepEqual(leaked, [])
})

// The db-reset resource runs scripts/db-reset.sh in a worktree. On the main checkout the Tiltfile defines a nav button
// instead, with requires_confirmation, whose command passes --confirmed and the project named in its label. The tests
// check the Tiltfile's output and command text only: running the script would reach docker.
function tiltObjects({ worktree = false, dirName = 'main' } = {}) {
  const run = tiltRun({ worktree, worker: '', dirName })
  assert.equal(run.status, 0, run.output)
  return JSON.parse(run.stdout).ObjectSet
}

test('db-reset in a worktree is a manual local resource, labelled data, that does not start on its own', { skip: skipNoTilt }, () => {
  const m = resource(tiltResult({ worktree: true }), 'db-reset')
  // tilt alpha tiltfile-result prints TriggerMode as a number: 2 is TRIGGER_MODE_MANUAL, and the app's auto 0 is the default.
  assert.equal(m.triggerMode, 2, `triggerMode ${m.triggerMode}`)
  assert.equal(resource(tiltResult(), 'app').triggerMode, 0)
  // tilt alpha tiltfile-result does not print auto_init, so the Tiltfile line is what this checks.
  assert.match(read('Tiltfile'), /local_resource\('db-reset',[^\n]*auto_init=False/)
  assert.deepEqual(m.labels, ['data'])
})

test('db-reset in a worktree runs scripts/db-reset.sh with no arguments, so it needs no confirmation', { skip: skipNoTilt }, () => {
  const m = resource(tiltResult({ worktree: true }), 'db-reset')
  assert.equal(m.argv.at(-1), 'scripts/db-reset.sh', m.cmd)
})

test('on the main checkout db-reset is a nav button that requires confirmation, and its command runs --confirmed for the project in its label', { skip: skipNoTilt }, () => {
  const objects = tiltObjects()
  const buttons = Object.values(objects['tilt.dev/v1alpha1, Resource=uibuttons'] ?? {})
  const button = buttons.find((b) => b.metadata?.name === 'db-reset')
  assert.ok(button, JSON.stringify(Object.keys(objects)))
  assert.equal(button.spec.requiresConfirmation, true, JSON.stringify(button.spec))
  assert.deepEqual(button.spec.location, { componentType: 'Global', componentID: 'nav' })
  // The label names the checkout and its pgdata volume, using Compose's project name rule.
  // The scratch checkout is named main, so the label names main and main_pgdata.
  assert.match(button.spec.text, /checkout main and volume main_pgdata/, button.spec.text)
  const cmd = Object.values(objects['tilt.dev/v1alpha1, Resource=cmds'] ?? {}).find((c) => c.metadata?.name === 'btn-db-reset')
  assert.ok(cmd, 'the button needs its command, btn-db-reset')
  assert.deepEqual(cmd.spec.args, ['scripts/db-reset.sh', '--confirmed', '--project', 'main'])
})

// Compose strips leading _ and - from the project name, so the button must name the project and volume without them.
for (const dirName of ['_lead', '-lead']) {
  test(`on a main checkout directory named ${dirName}, the button names the volume lead_pgdata and runs --project lead`, { skip: skipNoTilt }, () => {
    const objects = tiltObjects({ dirName })
    const button = Object.values(objects['tilt.dev/v1alpha1, Resource=uibuttons'] ?? {}).find((b) => b.metadata?.name === 'db-reset')
    assert.ok(button, JSON.stringify(Object.keys(objects)))
    assert.match(button.spec.text, new RegExp(`volume lead_pgdata$`), button.spec.text)
    const cmd = Object.values(objects['tilt.dev/v1alpha1, Resource=cmds'] ?? {}).find((c) => c.metadata?.name === 'btn-db-reset')
    assert.ok(cmd, 'the button needs its command, btn-db-reset')
    assert.deepEqual(cmd.spec.args, ['scripts/db-reset.sh', '--confirmed', '--project', 'lead'])
  })
}

test('the main checkout defines no db-reset local resource and no db-reset-request resource', { skip: skipNoTilt }, () => {
  const r = tiltResult()
  assert.equal(r['db-reset'], undefined)
  assert.equal(r['db-reset-request'], undefined)
})

test('a worktree defines no db-reset-request resource and no db-reset button', { skip: skipNoTilt }, () => {
  assert.equal(tiltResult({ worktree: true })['db-reset-request'], undefined)
  const buttons = Object.values(tiltObjects({ worktree: true })['tilt.dev/v1alpha1, Resource=uibuttons'] ?? {})
  assert.equal(buttons.find((b) => b.metadata?.name === 'db-reset'), undefined)
})

test('the Tilt section of the README names db-reset, the seed file and the main-checkout confirmation', () => {
  const readme = read('README.md')
  const start = readme.indexOf('## Running with Tilt')
  assert.notEqual(start, -1, 'README must have a "Running with Tilt" section')
  const section = readme.slice(start, readme.indexOf('\n## ', start + 1))
  assert.match(section, /`db-reset`/)
  assert.match(section, /server\/src\/db\/seed\.ts/)
  assert.match(section, /main checkout/)
})
