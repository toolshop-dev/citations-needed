import { readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const repoRoot = path.resolve(import.meta.dirname, '../..')

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === 'node_modules' || entry.name === '.git') return []
    const full = path.join(dir, entry.name)
    return entry.isDirectory() ? files(full) : [full]
  })
}

describe('the repository has no Rust', () => {
  it('no .rs file, Cargo.toml or Cargo.lock exists outside node_modules and .git', () => {
    const rust = files(repoRoot)
      .map((file) => path.relative(repoRoot, file))
      .filter((file) => file.endsWith('.rs') || /(^|\/)Cargo\.(toml|lock)$/.test(file))
    expect(rust).toEqual([])
  })
})
