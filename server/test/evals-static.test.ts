import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const EVALS = path.resolve(import.meta.dirname, '..', 'evals')

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    return statSync(full).isDirectory() ? filesUnder(full) : [full]
  })
}

const sources = () => filesUnder(EVALS).filter((f) => f.endsWith('.ts'))

describe('the harness stays off the database and off .env', () => {
  it('finds the evals sources it checks', () => {
    expect(sources().length).toBeGreaterThanOrEqual(4)
  })

  it('no evals file imports from src/db or a database driver', () => {
    for (const file of sources()) {
      const text = readFileSync(file, 'utf8')
      expect(text, file).not.toMatch(/from\s+['"][^'"]*src\/db\//)
      expect(text, file).not.toMatch(/from\s+['"](pg|drizzle-orm|@electric-sql\/pglite)['"]/)
    }
  })

  it('no evals file names a .env file, reads one, or reads the Anthropic key itself', () => {
    for (const file of sources()) {
      const text = readFileSync(file, 'utf8')
      // Matches a quoted or path-style ".env" only, so process.env is not caught.
      expect(text, file).not.toMatch(/(['"`/])\.env(['"`/])/)
      expect(text, file).not.toMatch(/ANTHROPIC_API_KEY/)
    }
  })

  it('each script runs main only when executed directly, not on import', () => {
    for (const name of ['structure.ts', 'plan.ts', 'select.ts']) {
      const text = readFileSync(path.join(EVALS, name), 'utf8')
      expect(text, name).toContain('if (import.meta.url === pathToFileURL(path.resolve(process.argv[1] ?? \'\')).href)')
    }
  })
})

// The import graph reachable from the eval scripts, following relative value imports (type-only imports are erased).
function reachableFrom(entries: string[]): Set<string> {
  const seen = new Set<string>()
  const queue = [...entries]
  while (queue.length) {
    const file = queue.shift()!
    if (seen.has(file)) continue
    seen.add(file)
    const text = readFileSync(file, 'utf8')
    for (const m of text.matchAll(/^import\s+(?!type\s)[^']*?\sfrom\s+'(\.[^']+)'/gm)) {
      queue.push(path.resolve(path.dirname(file), m[1]))
    }
  }
  return seen
}

describe('the import graph of the harness', () => {
  it('reaches no database connection module: only the schema definitions under src/db', () => {
    const entries = sources()
    const reached = [...reachableFrom(entries)].map((f) => path.relative(path.resolve(EVALS, '..'), f).split(path.sep).join('/'))
    const db = reached.filter((f) => f.startsWith('src/db/'))
    expect(db).toEqual(['src/db/schema.ts'])
  })
})
