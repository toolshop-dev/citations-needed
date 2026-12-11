import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Pen (#57 glyphs): the New argument action starts with a decorative "+".
describe('pen: New argument glyph', () => {
  it('the button has a decorative + outside its accessible name', () => {
    const s = readFileSync(`${process.cwd()}/src/pages/ArgumentsPage.tsx`, 'utf8')
    expect(s).toMatch(/<span aria-hidden="true">\+ <\/span>\s*New argument/)
  })
})
