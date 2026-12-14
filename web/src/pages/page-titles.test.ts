import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Pen: page titles are Source Serif 4. Arguments is 39 px phone / 48 px desktop; New Argument is 38 px phone / 46 px desktop; the rest are 38 / 48.
// The "Claims" section head is Source Serif 4 31 px (not an uppercase label). The argument view has no h1: the pen shows none.
const here = dirname(fileURLToPath(import.meta.url))
const page = (name: string) => readFileSync(join(here, name), 'utf8')

// Per-page pen sizes: [phone px, desktop px] for each page title h1.
const TITLE_PAGES: Record<string, [number, number]> = {
  'ArgumentsPage.tsx': [39, 48],
  'WorkPage.tsx': [38, 48],
  'BookmarksPage.tsx': [38, 48],
  'SettingsPage.tsx': [38, 48],
  'NewArgumentPage.tsx': [38, 46],
}

function h1Lines(source: string): string[] {
  return source.split('\n').filter((line) => line.includes('<h1'))
}

describe('pen: page titles', () => {
  for (const [name, [phone, desktop]] of Object.entries(TITLE_PAGES)) {
    it(`${name} sets its h1 in Source Serif 4, ${phone} px on phone and ${desktop} px from the desktop breakpoint`, () => {
      const lines = h1Lines(page(name))
      expect(lines.length, name).toBeGreaterThan(0)
      for (const line of lines) {
        expect(line, name).toContain('font-heading')
        expect(line, name).toContain(`text-[${phone}px]`)
        expect(line, name).toContain(`md:text-[${desktop}px]`)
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
