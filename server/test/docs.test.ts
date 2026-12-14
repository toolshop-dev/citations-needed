import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const repoRoot = path.resolve(import.meta.dirname, '../..')

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry)
    return statSync(full).isDirectory() ? sourceFiles(full) : full.endsWith('.ts') ? [full] : []
  })
}

function sectionsOf(markdown: string): Map<string, string> {
  const sections = new Map<string, string>()
  for (const chunk of markdown.split(/^## /m).slice(1)) {
    const [heading, ...body] = chunk.split('\n')
    sections.set(heading.trim(), body.join('\n'))
  }
  return sections
}

describe('environment variables', () => {
  it('.env.example lists exactly the variables the server and Compose read', () => {
    const read = new Set<string>()
    for (const file of sourceFiles(path.join(repoRoot, 'server/src'))) {
      const text = readFileSync(file, 'utf8')
      for (const match of text.matchAll(/['"]([A-Z][A-Z0-9_]+)['"]|\benv\.([A-Z][A-Z0-9_]+)/g)) {
        read.add(match[1] ?? match[2])
      }
    }
    for (const file of ['compose.yaml', 'compose.dev.yaml', 'compose.prod.yaml']) {
      for (const match of readFileSync(path.join(repoRoot, file), 'utf8').matchAll(/\$\{([A-Z][A-Z0-9_]*)/g)) {
        read.add(match[1])
      }
    }
    const example = readFileSync(path.join(repoRoot, '.env.example'), 'utf8')
    const listed = new Set(
      example
        .split('\n')
        .map((line) => /^([A-Z][A-Z0-9_]*)=/.exec(line)?.[1])
        .filter((name): name is string => Boolean(name)),
    )
    // NODE_ENV is Node's own switch, set by the Dockerfile (production) and by the developer's shell. It is not a
    // deployment setting, so .env.example does not list it; the logger reads it to choose the log format.
    read.delete('NODE_ENV')
    expect([...listed].sort()).toEqual([...read].sort())
  })

  it('.env.example lists every ${VAR} that compose.prod.yaml reads, and the six production keys', () => {
    const example = readFileSync(path.join(repoRoot, '.env.example'), 'utf8')
    const prod = readFileSync(path.join(repoRoot, 'compose.prod.yaml'), 'utf8')
    for (const match of prod.matchAll(/\$\{([A-Z][A-Z0-9_]*)/g)) expect(example, match[1]).toMatch(new RegExp(`^${match[1]}=`, 'm'))
    for (const key of ['SITE_ADDRESS', 'BACKUP_BUCKET', 'BACKUP_REGION', 'BACKUP_RETENTION_DAYS', 'SCW_ACCESS_KEY', 'SCW_SECRET_KEY']) {
      expect(example, key).toMatch(new RegExp(`^${key}=`, 'm'))
    }
  })

  it('.env.example lists POSTGRES_PASSWORD, which Compose reads for the database', () => {
    const example = readFileSync(path.join(repoRoot, '.env.example'), 'utf8')
    expect(example).toMatch(/^POSTGRES_PASSWORD=/m)
  })

  it('the Tiltfile requires exactly the five keys, and each is listed in .env.example', () => {
    const tiltfile = readFileSync(path.join(repoRoot, 'Tiltfile'), 'utf8')
    const constant = /^REQUIRED_KEYS = \[([^\]]*)\]/m.exec(tiltfile)?.[1]
    expect(constant, 'Tiltfile must define REQUIRED_KEYS').toBeDefined()
    const required = [...(constant ?? '').matchAll(/'([A-Z][A-Z0-9_]*)'/g)].map((m) => m[1])
    expect([...required].sort()).toEqual(
      ['POSTGRES_PASSWORD', 'WORKOS_API_KEY', 'WORKOS_CLIENT_ID', 'WORKOS_COOKIE_PASSWORD', 'WORKOS_REDIRECT_URI'],
    )
    const example = readFileSync(path.join(repoRoot, '.env.example'), 'utf8')
    for (const key of required) expect(example, key).toMatch(new RegExp(`^${key}=`, 'm'))
  })

  it('.env.example names the portless Tilt callback, and not the old 127.0.0.1:3000 one', () => {
    const example = readFileSync(path.join(repoRoot, '.env.example'), 'utf8')
    expect(example).toContain('https://app.citations-needed.localhost/callback')
    expect(example).not.toContain('127.0.0.1:3000/callback')
  })

  it('.env.example says Tilt sets the main checkout callback itself, so the WORKOS_REDIRECT_URI value here is not used under Tilt', () => {
    const example = readFileSync(path.join(repoRoot, '.env.example'), 'utf8')
    expect(example).not.toMatch(/Tilt in the main checkout uses the value in \.env/)
    expect(example).toMatch(/Tilt sets the main checkout's callback itself/)
    expect(example).toMatch(/not used under Tilt/)
  })

  it('.env.example says a worker callback is https://<worker>.app.citations-needed.localhost/callback, with no port', () => {
    const example = readFileSync(path.join(repoRoot, '.env.example'), 'utf8')
    expect(example).toContain('https://<worker>.app.citations-needed.localhost/callback')
  })

  it('.env.example holds placeholders only', () => {
    const example = readFileSync(path.join(repoRoot, '.env.example'), 'utf8')
    // The WorkOS keys stay empty in the example: no real key or cookie password is ever written there.
    expect(example).not.toMatch(/^WORKOS_(API_KEY|COOKIE_PASSWORD)=.+$/m)
  })
})

describe('README', () => {
  const sections = sectionsOf(readFileSync(path.join(repoRoot, 'README.md'), 'utf8'))

  it('has a Local setup section that mentions npm run dev, DATABASE_URL and docker compose', () => {
    const body = sections.get('Local setup')
    expect(body).toBeDefined()
    expect(body).toMatch(/npm run dev/)
    expect(body).toMatch(/DATABASE_URL/)
    expect(body).toMatch(/docker compose/)
  })

  it('has an Authentication section that says WorkOS AuthKit, sign-up is off, and accounts are created by hand', () => {
    const body = sections.get('Authentication')
    expect(body).toBeDefined()
    expect(body).toMatch(/WorkOS AuthKit/)
    expect(body).toMatch(/sign-up is off/i)
    expect(body).toMatch(/Creating an account by hand/)
    expect(body).toMatch(/WORKOS_REDIRECT_URI/)
  })

  it('no README section still describes basic auth or the AUTH_* variables', () => {
    const readme = readFileSync(path.join(repoRoot, 'README.md'), 'utf8')
    expect(readme).not.toMatch(/basic[- ]auth/i)
    expect(readme).not.toMatch(/AUTH_(USER|PASSWORD)_/)
  })

  it('has a Building the image section that mentions docker build', () => {
    const body = sections.get('Building the image')
    expect(body).toBeDefined()
    expect(body).toMatch(/docker build/)
  })

  it('has a Running with Tilt section covering up, down, the reset and the migrate service', () => {
    const body = sections.get('Running with Tilt')
    expect(body).toBeDefined()
    expect(body).toMatch(/tilt up/)
    expect(body).toMatch(/tilt down/)
    expect(body).toMatch(/docker compose down -v/)
    expect(body).toMatch(/migrate/)
  })

  it('Local setup uses compose.dev.yaml, and says the Tilt stack has no database host port', () => {
    const body = sections.get('Local setup')
    expect(body).toMatch(/docker compose -f compose\.yaml -f compose\.dev\.yaml/)
    expect(body).not.toMatch(/docker compose up -d db/)
    expect(body).toMatch(/Tilt/)
    expect(body).toMatch(/no host port/)
  })

  it('Running with Tilt says the reset (docker compose down -v) is also needed after a password change, because Postgres reads it only at first init', () => {
    const body = sections.get('Running with Tilt') ?? ''
    expect(body).toMatch(/^.*(POSTGRES_PASSWORD.*docker compose down -v|docker compose down -v.*POSTGRES_PASSWORD).*$/m)
    expect(body).toMatch(/only when it first (creates|initiali[sz]es)/)
  })

  it('Local setup and Running with Tilt say which variables db, migrate and app get, and to re-check .env after .env.example changes', () => {
    for (const name of ['Local setup', 'Running with Tilt']) {
      const body = sections.get(name) ?? ''
      expect(body, name).toMatch(/`db` gets `POSTGRES_PASSWORD`/)
      expect(body, name).toMatch(/`migrate` and `app` get every key in `\.env` plus `DATABASE_URL`/)
      expect(body, name).toMatch(/built from `POSTGRES_PASSWORD`/)
      expect(body, name).toMatch(/after pulling a change to `\.env\.example`/)
      expect(body, name).toMatch(/re-check `\.env` against `\.env\.example`/)
    }
  })

  it('Running with Tilt gives the wP.app. and wP.storybook. URL pattern for a worker and app. and storybook. for the main checkout, and says a worker callback is a manual WorkOS redirect', () => {
    const body = sections.get('Running with Tilt') ?? ''
    // Each name must be a whole table cell, so a URL with a port after its name does not count as a match.
    for (const url of [
      'https://app.citations-needed.localhost',
      'https://storybook.citations-needed.localhost',
      'https://wP.app.citations-needed.localhost',
      'https://wP.storybook.citations-needed.localhost',
    ]) {
      expect(body, url).toMatch(new RegExp(`\\| ${url.replace(/[.]/g, '\\.')} \\|`))
    }
    expect(body).not.toMatch(/https?:\/\/[A-Za-z0-9.*<>-]*citations-needed\.localhost:\d+/)
    expect(body).toMatch(/manual/i)
    expect(body).toMatch(/WorkOS/)
    expect(body).toMatch(/wP\.app\.citations-needed\.localhost\/callback/)
  })

  it('Running with Tilt says Tilt sets the main checkout callback, so WORKOS_REDIRECT_URI in .env is not used there, and the main callback is registered by hand', () => {
    const body = sections.get('Running with Tilt') ?? ''
    expect(body).not.toMatch(/For the main checkout, set `WORKOS_REDIRECT_URI`/)
    expect(body).toMatch(/Tilt sets the main checkout's callback/)
    expect(body).toMatch(/`WORKOS_REDIRECT_URI` in `\.env` is not used there/)
    expect(body).toMatch(/`https:\/\/app\.citations-needed\.localhost\/callback` must be registered in WorkOS by hand/)
  })

  it('Authentication gives the WorkOS wildcard redirect pattern for workers, and the main callback separately, all https with no port', () => {
    const body = sections.get('Authentication') ?? ''
    expect(body).not.toMatch(/for Tilt in the main checkout/)
    expect(body).toContain('https://*.app.citations-needed.localhost/callback')
    expect(body).toContain('https://app.citations-needed.localhost/callback')
  })

  it('no README, .env.example, Tiltfile or scripts file has the old app.<worker> or storybook.<worker> name order', () => {
    const files = [
      path.join(repoRoot, 'README.md'),
      path.join(repoRoot, '.env.example'),
      path.join(repoRoot, 'Tiltfile'),
      ...readdirSync(path.join(repoRoot, 'scripts')).map((name) => path.join(repoRoot, 'scripts', name)),
    ]
    for (const file of files) {
      const text = readFileSync(file, 'utf8')
      for (const old of ['app.wP', 'storybook.wP', 'app.<worker>']) {
        expect(text, `${path.relative(repoRoot, file)} must not contain ${old}`).not.toContain(old)
      }
    }
  })

  it('has a Deploying to Scaleway section that names every variable, the deploy, update, rollback and backup commands', () => {
    const body = sections.get('Deploying to Scaleway') ?? ''
    expect(body).not.toBe('')
    for (const name of ['SITE_ADDRESS', 'POSTGRES_PASSWORD', 'WORKOS_CLIENT_ID', 'WORKOS_API_KEY', 'WORKOS_REDIRECT_URI', 'WORKOS_COOKIE_PASSWORD', 'BACKUP_BUCKET', 'BACKUP_REGION', 'BACKUP_RETENTION_DAYS', 'SCW_ACCESS_KEY', 'SCW_SECRET_KEY']) {
      expect(body, name).toContain(name)
    }
    expect(body).toContain('docker compose -f compose.yaml -f compose.prod.yaml up -d --build')
    expect(body).toMatch(/git pull/)
    expect(body).toMatch(/git checkout/)
    expect(body).toContain('docker compose -f compose.yaml -f compose.prod.yaml run --rm backup /usr/local/bin/backup.sh')
    expect(body).toContain('docker compose -f compose.yaml -f compose.prod.yaml run --rm backup /usr/local/bin/restore.sh <key>')
  })

  it('Deploying to Scaleway says an owner-row database needs each owner WorkOS user ID before the update, and not for the first deploy', () => {
    const body = sections.get('Deploying to Scaleway') ?? ''
    const update = body.split('\n').find((line) => line.startsWith('To update')) ?? ''
    expect(update).toContain("A database with owner rows must have each owner's WorkOS user ID set (see the migration note under Authentication) before updating; the first deploy is unaffected.")
  })

  it('Deploying to Scaleway says the app and migrate containers get every key in .env, so the Scaleway keys reach them', () => {
    const body = sections.get('Deploying to Scaleway') ?? ''
    expect(body).toMatch(/every key in `\.env`/)
    expect(body).toMatch(/SCW_ACCESS_KEY/)
  })

  it('Deploying to Scaleway says a rollback past a migration needs the backup restored, and that product, region and price are in the issue', () => {
    const body = sections.get('Deploying to Scaleway') ?? ''
    expect(body).toMatch(/migration/)
    expect(body).toMatch(/restor/)
    expect(body).toMatch(/issue/)
    expect(body).toMatch(/product, region and price/)
  })

  it('Deploying to Scaleway is plain lines: each under 220 characters, and no table', () => {
    const body = sections.get('Deploying to Scaleway') ?? ''
    expect(body).not.toBe('')
    for (const line of body.split('\n')) {
      expect(line.length, line).toBeLessThan(220)
      expect(line, line).not.toMatch(/^\|/)
    }
  })

  it('Local setup mentions npm run stack:config', () => {
    expect(sections.get('Local setup') ?? '').toMatch(/npm run stack:config/)
  })

  it('Building the image says host.docker.internal needs --add-host on Linux Docker Engine', () => {
    const body = sections.get('Building the image') ?? ''
    expect(body).toMatch(/--add-host=host\.docker\.internal:host-gateway/)
    expect(body).toMatch(/Linux/)
  })

  it('Local setup and Running with Tilt say POSTGRES_PASSWORD may use only letters, digits and - . _ ~, and that Compose does not check it', () => {
    for (const name of ['Local setup', 'Running with Tilt']) {
      const body = sections.get(name)
      expect(body, name).toMatch(/POSTGRES_PASSWORD/)
      expect(body, name).toMatch(/only letters, digits and - \. _ ~/)
      expect(body, name).toMatch(/Compose (itself )?does not check/)
    }
  })
})
