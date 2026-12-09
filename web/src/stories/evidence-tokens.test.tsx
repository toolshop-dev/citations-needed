import { readFileSync } from 'node:fs'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { EvidenceBadge } from '@/components/design/evidence-badge'
import { EVIDENCE_TYPES } from '@/lib/claims'

afterEach(() => cleanup())

const CSS = readFileSync(`${process.cwd()}/src/index.css`, 'utf8')
const block = (selector: RegExp) => {
  const m = CSS.match(selector)
  if (!m) throw new Error(`block not found: ${selector}`)
  return m[1]
}
const ROOT = block(/:root\s*\{([\s\S]*?)\n\}/)
const THEME = block(/@theme inline\s*\{([\s\S]*?)\n\}/)

// Every wash/ink class the badge renders, across all six values.
function badgeTokenClasses(): string[] {
  return EVIDENCE_TYPES.flatMap((evidence) => {
    const { container, unmount } = render(<EvidenceBadge evidence={evidence} />)
    const classes = Array.from(container.querySelectorAll('[class]')).flatMap((el) =>
      (el.getAttribute('class') ?? '').split(/\s+/).filter((c) => /^(bg|text)-parchment-[a-z-]+$/.test(c)),
    )
    unmount()
    return classes
  })
}

describe('criterion 2: badge classes name their wash and ink tokens', () => {
  it('uses only wash and ink token classes', () => {
    const classes = badgeTokenClasses()
    expect(classes.length).toBeGreaterThan(0)
    for (const c of classes) expect(c).toMatch(/-(wash|ink)$/)
  })
})

describe('criterion 3: every badge token is declared in :root and @theme inline', () => {
  it('declares each token var and theme colour', () => {
    const names = [...new Set(badgeTokenClasses().map((c) => c.replace(/^(bg|text)-parchment-/, '')))]
    expect(names.length).toBe(12)
    for (const name of names) {
      expect(ROOT, `--parchment-${name} in :root`).toMatch(new RegExp(`--parchment-${name}:`))
      expect(THEME, `--color-parchment-${name} in @theme inline`).toMatch(new RegExp(`--color-parchment-${name}:`))
    }
  })
})
