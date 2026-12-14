import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Pen: every serif heading (page titles, the Claims section head, the bookmark and reading titles) is Source Serif 4.
// The section labels in WorkPage and bookmark detail are Inter in the pen, so they must not use font-heading.
// DesignSystemPage is a developer page outside the pen, so it is not checked here.
const here = dirname(fileURLToPath(import.meta.url))
const srcDir = join(here, '..')
const read = (rel: string) => readFileSync(join(srcDir, rel), 'utf8')
const linesWith = (source: string, needle: string) => source.split('\n').filter((line) => line.includes(needle))

describe('pen: heading face', () => {
  it('--font-heading is Source Serif 4', () => {
    const css = readFileSync(join(srcDir, 'index.css'), 'utf8')
    expect(css).toMatch(/--font-heading:\s*"Source Serif 4"/)
  })

  it('every page h1 in the title pages uses font-heading', () => {
    const pages = readdirSync(join(srcDir, 'pages')).filter((f) => /Page\.tsx$/.test(f) && f !== 'DesignSystemPage.tsx')
    let checked = 0
    for (const name of pages) {
      for (const line of linesWith(read(`pages/${name}`), '<h1')) {
        checked += 1
        expect(line, name).toContain('font-heading')
      }
    }
    expect(checked).toBeGreaterThan(0)
  })

  it('the Claims section head in ArgumentPage uses font-heading', () => {
    const line = linesWith(read('pages/ArgumentPage.tsx'), '>Claims</h2>')[0]
    expect(line).toBeDefined()
    expect(line).toContain('font-heading')
  })

  it('the bookmark title and the reading pane heading use font-heading', () => {
    const bookmark = linesWith(read('components/design/bookmark-detail.tsx'), 'md:text-[39px]')
    expect(bookmark.length).toBeGreaterThan(0)
    for (const line of bookmark) expect(line).toContain('font-heading')
    const reading = linesWith(read('components/design/reading-pane.tsx'), 'leading-')
    expect(reading.length).toBeGreaterThan(0)
    for (const line of reading) expect(line).toContain('font-heading')
  })

  it('the Inter section labels do not use font-heading', () => {
    for (const line of linesWith(read('components/design/bookmark-detail.tsx'), '<h2')) {
      expect(line).not.toContain('font-heading')
    }
    for (const line of linesWith(read('pages/WorkPage.tsx'), '<h2')) {
      expect(line).not.toContain('font-heading')
    }
  })
})

describe('pen-build-audit skill: heading face', () => {
  it('says font-heading is Source Serif 4, not Newsreader', () => {
    const skill = readFileSync(join(here, '../../../.claude/skills/pen-build-audit/SKILL.md'), 'utf8')
    const line = skill.split('\n').find((l) => l.includes('font-heading'))
    expect(line).toBeDefined()
    expect(line).toContain('Source Serif 4')
    expect(line).not.toContain('Newsreader')
  })
})
