import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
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
    for (const file of ['compose.yaml', 'compose.dev.yaml']) {
      const composePath = path.join(repoRoot, file)
      if (!existsSync(composePath)) continue
      for (const match of readFileSync(composePath, 'utf8').matchAll(/\$\{([A-Z][A-Z0-9_]*)/g)) {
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
    expect([...listed].sort()).toEqual([...read].sort())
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

  it('Running with Tilt gives the app. and storybook. URL pattern for the main checkout and a worker, and says a worker callback is a manual WorkOS redirect', () => {
    const body = sections.get('Running with Tilt') ?? ''
    for (const url of [
      'http://app.citations-needed.localhost:1355',
      'http://storybook.citations-needed.localhost:1355',
      'http://app.wP.citations-needed.localhost:1355',
      'http://storybook.wP.citations-needed.localhost:1355',
    ]) {
      expect(body, url).toContain(url)
    }
    expect(body).toMatch(/manual/i)
    expect(body).toMatch(/WorkOS/)
    expect(body).toMatch(/app\.wP\.citations-needed\.localhost:1355\/callback/)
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
