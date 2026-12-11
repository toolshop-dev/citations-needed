import { readFileSync } from 'node:fs'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ArgumentListRow } from '@/components/design/argument-list-row'
import { CollapsibleSection } from '@/components/design/collapsible-section'

afterEach(() => cleanup())

// The pen's parchment tokens (citations-needed.pen, variables). The build's index.css must match.
const PEN_TOKENS: Record<string, string> = {
  'parchment-paper': '#FCFAF5', 'parchment-sheet': '#FFFEFB', 'parchment-rule': '#E6DFD2', 'parchment-accent': '#79462E',
  'parchment-ink': '#2D241B', 'parchment-muted-ink': '#655642', 'parchment-count-wash': '#F3EDE1', 'parchment-active-wash': '#F7EEDF',
  'parchment-statistic-wash': '#F7EED2', 'parchment-statistic-ink': '#624707', 'parchment-secondary-paper': '#F9F5ED',
  'parchment-branch-rule': '#E4DAC8', 'parchment-progress-rule': '#E6D9C3', 'parchment-progress-ink': '#645540',
  'parchment-pending-ink': '#77654C', 'parchment-selected-wash': '#F6EDDF', 'parchment-claim-preview': '#574733',
  'parchment-annotation-paper': '#F8F3EA', 'parchment-skeleton': '#EEE8DE', 'parchment-positive-ink': '#315C43',
  'parchment-assumption-ink': '#554179', 'parchment-assumption-wash': '#EAE6F4', 'parchment-holds-as-stated-wash': '#E3EEE6',
  'parchment-logic-gap-ink': '#824532', 'parchment-logic-gap-wash': '#FAE8E0', 'parchment-source-ink': '#305677',
  'parchment-source-wash': '#E3ECF5', 'parchment-counter-ink': '#753C60', 'parchment-counter-wash': '#F2E6ED',
  'parchment-destructive-ink': '#9E352C',
}

describe('pen: criterion 1, parchment tokens match the pen', () => {
  const css = readFileSync(`${process.cwd()}/src/index.css`, 'utf8')
  for (const [name, value] of Object.entries(PEN_TOKENS)) {
    it(`--${name} is ${value}`, () => {
      const m = css.match(new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`))
      expect(m?.[1].toUpperCase()).toBe(value.toUpperCase())
    })
  }
})

describe('pen: criterion 2, claims are not numbered', () => {
  it('no claim-list component prefixes claim text with a number', () => {
    const files = ['components/design/claim-tree.tsx', 'components/design/claim-row.tsx', 'pages/ArgumentPage.tsx']
    for (const f of files) {
      const s = readFileSync(`${process.cwd()}/src/${f}`, 'utf8')
      expect(s, f).not.toMatch(/\$\{\s*(index|i|idx)\s*\+\s*1\s*\}\.?\s/)
      expect(s, f).not.toMatch(/\{\s*(index|i|idx)\s*\+\s*1\s*\}\./)
    }
  })
})

describe('pen: criterion 5, argument row title is 15 px, weight 600', () => {
  for (const variant of ['desktop', 'phone'] as const) {
    it(`${variant} title`, () => {
      render(<ArgumentListRow title="Coffee improves focus" claimCount={1} flaggedCount={0} bookmarkCount={0} lastChanged="1 Dec" variant={variant} />)
      const title = screen.getByText('Coffee improves focus')
      expect(title.className).toContain('text-[15px]')
      expect(title.className).toContain('font-semibold')
    })
  }
})

describe('pen: criterion 13, chevrons are 15 px', () => {
  it('the collapsible section chevron is 15 px', () => {
    const { container } = render(<CollapsibleSection title="Full argument">body</CollapsibleSection>)
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('class')).toContain('size-[15px]')
  })
})
