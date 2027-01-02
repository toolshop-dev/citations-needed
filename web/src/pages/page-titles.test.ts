import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Pen: page titles are Source Serif 4. The Arguments home (issue 157) uses the shared masthead at 30 px phone / 38 px desktop, like the list; the rest are 38 / 48.
// The "Claims" section head is Source Serif 4 31 px (not an uppercase label). The argument view has no h1: the pen shows none.
const here = dirname(fileURLToPath(import.meta.url))
const page = (name: string) => readFileSync(join(here, name), 'utf8')

// Per-page pen sizes: [phone px, desktop px] for each page title h1.
const TITLE_PAGES: Record<string, [number, number]> = {
  'ArgumentsPage.tsx': [30, 38],
  'AllArgumentsPage.tsx': [30, 38],
  'WorkPage.tsx': [38, 48],
  // The bookmarks masthead: 30 px on phone (BCwSg), 38 px on desktop (xiPHw), both weight 500.
  'BookmarksPage.tsx': [30, 38],
  'SettingsPage.tsx': [38, 48],
}

// A page that uses the shared Masthead passes its title size as a size= prop; the h1 and its font live in the component.
const mastheadSource = readFileSync(join(here, '../components/design/sticky-masthead.tsx'), 'utf8')

function h1Lines(source: string): string[] {
  return source.split('\n').filter((line) => line.includes('<h1') || line.includes('size="text-'))
}

// Match whole class tokens, not substrings: md:text-[39px] contains text-[39px],
// so a substring check passes even when the phone size is missing.
function hasClass(line: string, token: string): boolean {
  const className = line.match(/(?:className|size)="([^"]*)"/)?.[1] ?? ''
  return className.split(/\s+/).includes(token)
}

function expectTitleLine(line: string, phone: number, desktop: number) {
  // The masthead sets the heading face on every title it renders.
  const fontHeading = line.includes('size="') ? mastheadSource.includes('font-heading') : hasClass(line, 'font-heading')
  expect(fontHeading).toBe(true)
  expect(hasClass(line, `text-[${phone}px]`)).toBe(true)
  expect(hasClass(line, `md:text-[${desktop}px]`)).toBe(true)
  expect(hasClass(line, 'text-2xl')).toBe(false)
}

describe('pen: page titles', () => {
  for (const [name, [phone, desktop]] of Object.entries(TITLE_PAGES)) {
    it(`${name} sets its h1 in Source Serif 4, ${phone} px on phone and ${desktop} px from the desktop breakpoint`, () => {
      // The phone detail's 28 px work title is its own masthead, checked below; the list masthead is the 30/38 px one.
      const lines = h1Lines(page(name)).filter((line) => !(name === 'BookmarksPage.tsx' && line.includes('text-[28px]')))
      expect(lines.length, name).toBeGreaterThan(0)
      for (const line of lines) {
        expectTitleLine(line, phone, desktop)
      }
    })
  }

  // Pen oFLkn: the phone detail's masthead is the work title at 28 px, weight 500, with no desktop size.
  it('BookmarksPage.tsx sets the phone detail title at 28 px, weight 500, with no md size', () => {
    const line = h1Lines(page('BookmarksPage.tsx')).find((l) => l.includes('text-[28px]'))
    expect(line).toBeDefined()
    expect(hasClass(line ?? '', 'font-medium')).toBe(true)
    expect(line).not.toContain('md:text-')
  })

  // Guard: a desktop size must not stand in for a missing phone size.
  it('fails when the phone size token is missing, even though the desktop token is present', () => {
    expect(() =>
      expectTitleLine('<h1 className="font-heading md:text-[39px] md:text-[48px]">Arguments</h1>', 39, 48),
    ).toThrow()
    expect(() =>
      expectTitleLine('<h1 className="font-heading md:text-[38px] md:text-[46px]">New argument</h1>', 38, 46),
    ).toThrow()
  })
})

describe('pen: Claims section head', () => {
  it('is Source Serif 4 31 px, not an uppercase label', () => {
    const line = page('ArgumentPage.tsx').split('\n').find((l) => l.includes('>Claims</h2>'))
    expect(line).toBeDefined()
    expect(hasClass(line!, 'font-heading')).toBe(true)
    expect(hasClass(line!, 'text-[31px]')).toBe(true)
    expect(hasClass(line!, 'uppercase')).toBe(false)
  })
})
