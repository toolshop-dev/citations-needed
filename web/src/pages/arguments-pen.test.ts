import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Pen (#57 glyphs): the New argument action starts with a decorative "+". It lives on the list screen (#128); the home has none.
describe('pen: New argument glyph', () => {
  it('the list screen button has a decorative + outside its accessible name', () => {
    const s = readFileSync(`${process.cwd()}/src/pages/AllArgumentsPage.tsx`, 'utf8')
    expect(s).toContain('<span aria-hidden="true">＋  </span>New argument')
  })

  it('the home has no New argument action', () => {
    const s = readFileSync(`${process.cwd()}/src/pages/ArgumentsPage.tsx`, 'utf8')
    expect(s).not.toContain('New argument')
  })
})
