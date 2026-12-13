import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Pen: page titles are Source Serif 4, 38 px on phone and 48 px from the desktop breakpoint.
// The "Claims" section head is Source Serif 4 31 px (not an uppercase label). The argument view has no h1: the pen shows none.
const here = dirname(fileURLToPath(import.meta.url))
const page = (name: string) => readFileSync(join(here, name), 'utf8')

const TITLE_PAGES = [
  'ArgumentsPage.tsx',
  'WorkPage.tsx',
  'BookmarksPage.tsx',
  'SettingsPage.tsx',
  'NewArgumentPage.tsx',
]

function h1Lines(source: string): string[] {
  return source.split('\n').filter((line) => line.includes('<h1'))
}

describe('pen: page titles', () => {
  for (const name of TITLE_PAGES) {
    it(`${name} sets its h1 in Source Serif 4 38 px, 48 px from the desktop breakpoint`, () => {
      const lines = h1Lines(page(name))
      expect(lines.length, name).toBeGreaterThan(0)
      for (const line of lines) {
        expect(line, name).toContain('font-heading')
        expect(line, name).toContain('text-[38px]')
        expect(line, name).toContain('md:text-[48px]')
        expect(line, name).not.toContain('text-2xl')
      }
    })
  }
})

describe('pen: Claims section head', () => {
  it('is Source Serif 4 31 px, not an uppercase label', () => {
    const line = page('ArgumentPage.tsx').split('\n').find((l) => l.includes('>Claims</h2>'))
    expect(line).toBeDefined()
    expect(line).toContain('font-heading')
    expect(line).toContain('text-[31px]')
    expect(line).not.toContain('uppercase')
  })
})
