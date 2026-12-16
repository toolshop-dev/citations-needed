import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Pen (s7AAOs, XfrS4): the list screen header has no New argument button; the home has none either.
describe('pen: New argument glyph', () => {
  it('the list screen has no New argument button', () => {
    const s = readFileSync(`${process.cwd()}/src/pages/AllArgumentsPage.tsx`, 'utf8')
    expect(s).not.toContain('New argument')
    expect(s).not.toContain('＋')
  })

  it('the home has no New argument action', () => {
    const s = readFileSync(`${process.cwd()}/src/pages/ArgumentsPage.tsx`, 'utf8')
    expect(s).not.toContain('New argument')
  })
})
