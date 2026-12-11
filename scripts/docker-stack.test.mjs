import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { redactEnvironment } from './stack-config.mjs'

const root = path.resolve(import.meta.dirname, '..')
const read = (file) => readFileSync(path.join(root, file), 'utf8')
// Scratch directories left by earlier runs; the last test checks this run added none.
const scratchBefore = new Set(readdirSync(tmpdir()))
const hasCompose = spawnSync('docker', ['compose', 'version'], { encoding: 'utf8' }).status === 0
const skipNoDocker = hasCompose ? false : 'docker compose is not available'

// Resolves the compose files with a placeholder .env, in a scratch copy, so the
// test never reads or needs a real .env.
function composeConfig(files) {
  const dir = mkdtempSync(path.join(tmpdir(), 'stack-config-'))
  try {
    for (const file of [...files, 'Dockerfile']) copyFileSync(path.join(root, file), path.join(dir, path.basename(file)))
    copyFileSync(path.join(root, '.env.example'), path.join(dir, '.env'))
    const args = files.flatMap((file) => ['-f', path.join(dir, path.basename(file))])
    const result = spawnSync('docker', ['compose', ...args, 'config', '--format', 'json'], { cwd: dir, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
    return JSON.parse(result.stdout)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const stack = () => composeConfig(['compose.yaml'])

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
    assert.equal(service(cfg, name).environment?.WORKOS_REDIRECT_URI, 'http://localhost:5173/callback', `${name} must read .env`)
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

test('the image never copies .env, and .dockerignore excludes it (guard)', () => {
  assert.doesNotMatch(read('Dockerfile'), /^COPY .*\.env\b/m)
  assert.match(read('.dockerignore'), /^\.env$/m)
})

test('Tiltfile runs compose.yaml and orders db, migrate, app', () => {
  const tilt = read('Tiltfile')
  assert.match(tilt, /^\s*local_resource\('portless', 'scripts\/portless-alias\.sh ' \+ app_name, resource_deps=\['app'\], links=\[app_url\]/m)
  assert.match(tilt, /HERDR_WORKSPACE_ID/)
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

// Runs the Tiltfile in a scratch copy with the given POSTGRES_PASSWORD line.
function tiltfileRun(passwordLine) {
  const dir = mkdtempSync(path.join(tmpdir(), 'stack-tilt-'))
  try {
    for (const file of ['Tiltfile', 'compose.yaml', 'Dockerfile']) copyFileSync(path.join(root, file), path.join(dir, file))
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
    for (const file of ['Tiltfile', 'compose.yaml', 'Dockerfile']) copyFileSync(path.join(root, file), path.join(dir, file))
    writeFileSync(path.join(dir, '.env'), envText)
    const result = spawnSync('tilt', ['alpha', 'tiltfile-result', '-f', path.join(dir, 'Tiltfile')], { cwd: dir, encoding: 'utf8' })
    return { status: result.status, output: `${result.stdout}${result.stderr}` }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const REQUIRED_KEYS = ['POSTGRES_PASSWORD', 'WORKOS_CLIENT_ID', 'WORKOS_API_KEY', 'WORKOS_REDIRECT_URI', 'WORKOS_COOKIE_PASSWORD']
const envWith = (overrides) => {
  const values = { POSTGRES_PASSWORD: 'Safe-pass_1', WORKOS_CLIENT_ID: 'user-one', WORKOS_API_KEY: 'change-me', WORKOS_REDIRECT_URI: 'user-two', WORKOS_COOKIE_PASSWORD: 'change-me', ...overrides }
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

test('Tiltfile accepts a .env that sets the five required keys and no optional ones', { skip: skipNoTilt }, () => {
  const run = tiltfileRunEnv(envWith({}))
  assert.equal(run.status, 0, run.output)
})

test('Tiltfile failure says how to fix .env and never prints a secret value', { skip: skipNoTilt }, () => {
  const run = tiltfileRunEnv(envWith({ POSTGRES_PASSWORD: 'zz-secret-pg', WORKOS_API_KEY: 'zz-secret-one', WORKOS_COOKIE_PASSWORD: '' }))
  assert.equal(run.status, 5, run.output)
  assert.match(run.output, /copy \.env\.example to \.env again, then add the keys listed/)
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

// Runs tilt alpha tiltfile-result on a scratch main checkout, or on a git worktree of it. A worktree gets
// HERDR_WORKSPACE_ID=worker when worker is set, and no such variable otherwise. Returns each resource's links,
// command and the app's ServiceYAML, as Tilt would show them. The scratch directory is removed before returning.
function tiltResult({ worktree = false, worker = '' } = {}) {
  const run = tiltRun({ worktree, worker })
  assert.equal(run.status, 0, run.output)
  const manifests = JSON.parse(run.stdout).Manifests
  return Object.fromEntries(
    manifests.map((m) => [
      m.Name,
      {
        links: (m.DeployTarget?.Links ?? []).map((link) => `${link.URL.Scheme}://${link.URL.Host}${link.URL.Path}`),
        serviceYAML: m.DeployTarget?.ServiceYAML ?? '',
        cmd: (m.DeployTarget?.UpdateCmdSpec?.args ?? m.DeployTarget?.ServeCmd?.Argv ?? []).join(' '),
        triggerMode: m.TriggerMode,
      },
    ]),
  )
}

// Runs tilt alpha tiltfile-result in a scratch main checkout (or a worktree of it) with exactly envText as .env.
// verbose adds -v, which is how Tilt prints warn() lines. Returns the status, stdout, stderr, and stdout plus stderr as output.
function tiltRun({ worktree = false, worker = '', envText = envWith({}), verbose = false } = {}) {
  const base = mkdtempSync(path.join(tmpdir(), 'stack-tilt-'))
  try {
    const main = path.join(base, 'main')
    mkdirSync(main)
    for (const file of ['Tiltfile', 'compose.yaml', 'Dockerfile']) copyFileSync(path.join(root, file), path.join(main, file))
    writeFileSync(path.join(main, '.env'), envText)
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
      copyFileSync(path.join(main, '.env'), path.join(dir, '.env'))
    }
    const env = { ...process.env }
    delete env.HERDR_WORKSPACE_ID
    if (worker) env.HERDR_WORKSPACE_ID = worker
    const args = ['alpha', 'tiltfile-result', ...(verbose ? ['-v'] : []), '-f', path.join(dir, 'Tiltfile')]
    const result = spawnSync('tilt', args, { cwd: dir, env, encoding: 'utf8' })
    return { status: result.status, stdout: result.stdout, stderr: result.stderr, output: `${result.stdout}${result.stderr}` }
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
}

function resource(result, name) {
  assert.ok(result[name], `the Tiltfile must define a "${name}" resource`)
  return result[name]
}

test('main checkout: app and portless link to app.citations-needed, storybook to storybook.citations-needed, all on 1355', { skip: skipNoTilt }, () => {
  const r = tiltResult()
  assert.deepEqual(resource(r, 'app').links, ['http://app.citations-needed.localhost:1355'])
  assert.deepEqual(resource(r, 'portless').links, ['http://app.citations-needed.localhost:1355'])
  assert.deepEqual(resource(r, 'storybook').links, ['http://storybook.citations-needed.localhost:1355'])
  assert.match(resource(r, 'portless').cmd, /scripts\/portless-alias\.sh app\.citations-needed$/)
  assert.match(resource(r, 'storybook').cmd, /scripts\/storybook\.sh storybook\.citations-needed$/)
  for (const [name, m] of Object.entries(r)) for (const link of m.links) assert.match(link, /:1355$/, `${name} must link on port 1355`)
})

test('main checkout: storybook is auto-started, not auto_init=False', { skip: skipNoTilt }, () => {
  const r = tiltResult()
  assert.equal(resource(r, 'storybook').triggerMode, resource(r, 'app').triggerMode, 'storybook must start with the other resources')
})

test('worker wP: app and portless link to wP.app.citations-needed, and the app callback is its own', { skip: skipNoTilt }, () => {
  const r = tiltResult({ worktree: true, worker: 'wP' })
  assert.deepEqual(resource(r, 'app').links, ['http://wP.app.citations-needed.localhost:1355'])
  assert.deepEqual(resource(r, 'portless').links, ['http://wP.app.citations-needed.localhost:1355'])
  assert.match(resource(r, 'app').serviceYAML, /WORKOS_REDIRECT_URI: http:\/\/wP\.app\.citations-needed\.localhost:1355\/callback$/m)
  assert.match(resource(r, 'portless').cmd, /scripts\/portless-alias\.sh wP\.app\.citations-needed$/)
})

test('worker wP: storybook links to wP.storybook.citations-needed on 1355', { skip: skipNoTilt }, () => {
  const r = tiltResult({ worktree: true, worker: 'wP' })
  assert.deepEqual(resource(r, 'storybook').links, ['http://wP.storybook.citations-needed.localhost:1355'])
  assert.match(resource(r, 'storybook').cmd, /scripts\/storybook\.sh wP\.storybook\.citations-needed$/)
})

test('a worktree with no HERDR_WORKSPACE_ID keeps the error portless resource and gets no app or storybook link', { skip: skipNoTilt }, () => {
  const r = tiltResult({ worktree: true })
  assert.match(resource(r, 'portless').cmd, /no HERDR_WORKSPACE_ID/)
  assert.deepEqual(resource(r, 'portless').links, [])
  assert.deepEqual(resource(r, 'app').links, [])
  assert.deepEqual(resource(r, 'storybook').links, [])
})

const OLD_CALLBACK = 'http://citations-needed.localhost:1355/callback'
const NEW_CALLBACK = 'http://app.citations-needed.localhost:1355/callback'
const warningText = /WORKOS_REDIRECT_URI in \.env must be http:\/\/app\.citations-needed\.localhost:1355\/callback/

test('main checkout warns when .env still has the old callback name, and the load still succeeds', { skip: skipNoTilt }, () => {
  const run = tiltRun({ envText: envWith({ WORKOS_REDIRECT_URI: OLD_CALLBACK }), verbose: true })
  assert.equal(run.status, 0, run.output)
  assert.match(run.output, warningText)
  assert.match(run.output, /registered in WorkOS/)
  assert.equal(run.stderr.includes(OLD_CALLBACK), false, 'the warning must not print the value from .env')
})

test('main checkout gives no callback warning when .env already has the new name', { skip: skipNoTilt }, () => {
  const run = tiltRun({ envText: envWith({ WORKOS_REDIRECT_URI: NEW_CALLBACK }), verbose: true })
  assert.equal(run.status, 0, run.output)
  assert.doesNotMatch(run.output, warningText)
})

test('a worker ID with $, quotes or spaces fails the load and names HERDR_WORKSPACE_ID', { skip: skipNoTilt }, () => {
  for (const worker of ['w$P', 'w"P', "w'P", 'w P']) {
    const run = tiltRun({ worktree: true, worker })
    assert.equal(run.status, 5, `${worker}\n${run.output}`)
    assert.match(run.output, /HERDR_WORKSPACE_ID must be letters, digits or hyphens/, worker)
  }
})

test('a worker ID that starts with a hyphen fails the load and names HERDR_WORKSPACE_ID, because portless reads it as a flag', { skip: skipNoTilt }, () => {
  for (const worker of ['-x', '-', '-foo']) {
    const run = tiltRun({ worktree: true, worker })
    assert.equal(run.status, 5, `${worker}\n${run.output}`)
    assert.match(run.output, /HERDR_WORKSPACE_ID must be letters, digits or hyphens/, worker)
  }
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

test('production app gets the public https callback from SITE_ADDRESS, so the session cookie is Secure', { skip: skipNoDocker }, () => {
  const env = service(prodConfig(), 'app').environment ?? {}
  assert.equal(env.WORKOS_REDIRECT_URI, 'https://example.com/callback')
})

test('production ignores an http WORKOS_REDIRECT_URI in .env and a PORTLESS_CALLBACK in the shell', { skip: skipNoDocker }, () => {
  const envText = read('.env.example').replace(/^WORKOS_REDIRECT_URI=.*$/m, 'WORKOS_REDIRECT_URI=http://citations-needed.localhost:1355/callback')
  const cfg = prodConfig({ envText, shellEnv: { PORTLESS_CALLBACK: 'http://citations-needed.localhost:1355/callback' } })
  assert.equal(service(cfg, 'app').environment?.WORKOS_REDIRECT_URI, 'https://example.com/callback')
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
