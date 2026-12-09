import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const read = (file) => readFileSync(path.join(root, file), 'utf8')
const hasCompose = spawnSync('docker', ['compose', 'version'], { encoding: 'utf8' }).status === 0
const skipNoDocker = hasCompose ? false : 'docker compose is not available'

// Resolves the compose files with a placeholder .env, in a scratch copy, so the
// test never reads or needs a real .env.
function composeConfig(files) {
  const dir = mkdtempSync(path.join(tmpdir(), 'stack-config-'))
  for (const file of [...files, 'Dockerfile']) copyFileSync(path.join(root, file), path.join(dir, path.basename(file)))
  copyFileSync(path.join(root, '.env.example'), path.join(dir, '.env'))
  const args = files.flatMap((file) => ['-f', path.join(dir, path.basename(file))])
  const result = spawnSync('docker', ['compose', ...args, 'config', '--format', 'json'], { cwd: dir, encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  return JSON.parse(result.stdout)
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

test('app publishes only 127.0.0.1:3000', { skip: skipNoDocker }, () => {
  const ports = (service(stack(), 'app').ports ?? []).map((p) => `${p.host_ip}:${p.published}:${p.target}`)
  assert.deepEqual(ports, ['127.0.0.1:3000:3000'])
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
    assert.equal(service(cfg, name).environment?.AUTH_PASSWORD_ONE, 'change-me', `${name} must read .env`)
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
  assert.match(tilt, /^docker_compose\('compose\.yaml'\)/m)
  assert.match(tilt, /^dc_resource\('migrate',.*resource_deps=\['db'\]/m)
  assert.match(tilt, /^dc_resource\('app',.*resource_deps=\['migrate'\]/m)
})

test('compose.dev.yaml publishes db on 127.0.0.1:5432 for local development', { skip: skipNoDocker }, () => {
  const cfg = composeConfig(['compose.yaml', 'compose.dev.yaml'])
  const ports = (service(cfg, 'db').ports ?? []).map((p) => `${p.host_ip}:${p.published}:${p.target}`)
  assert.deepEqual(ports, ['127.0.0.1:5432:5432'])
})
