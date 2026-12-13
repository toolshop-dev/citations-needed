import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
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

describe('pen: criterion 2, argument rows are not numbered', () => {
  // Claim rows are numbered by the pen (claim-tree.tsx, claim-row.tsx); claim-row-pen.test.tsx and claim-tree-numbering.test.tsx cover them.
  const files = [
    'components/design/argument-list-row.tsx',
    'pages/ArgumentsPage.tsx',
    'pages/ArgumentPage.tsx',
  ]
  for (const f of files) {
    it(`${f} has no claim or row numbering`, () => {
      const s = readFileSync(`${process.cwd()}/src/${f}`, 'utf8')
      expect(s, f).not.toMatch(/\b(index|i|idx|claimIndex|number)\s*\+\s*1\b/)
      expect(s, f).not.toMatch(/\.number\b/)
      expect(s, f).not.toMatch(/\bclaimNumber\b/)
    })
  }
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

describe('pen: "Open reading →" and "Reading open" are gone', () => {
  it('no source file in web/src carries either label', () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
      )
    const files = walk(process.cwd() + '/src').filter((f) => /\.(tsx|ts)$/.test(f) && !f.endsWith('pen-guards.test.tsx'))
    const hits = files.filter((f) => /Open reading →|Reading open/.test(readFileSync(f, 'utf8')))
    expect(hits).toEqual([])
  })
})

describe('pen: select chevrons are 15 px', () => {
  const src = readFileSync(`${process.cwd()}/src/components/ui/select.tsx`, 'utf8')
  const body = (name: string) => src.slice(src.indexOf(`function ${name}`), src.indexOf('\n}\n', src.indexOf(`function ${name}`)))
  it('the trigger chevron is 15 px', () => {
    expect(src).toMatch(/<ChevronDownIcon className="pointer-events-none size-\[15px\]/)
  })
  for (const name of ['SelectScrollUpButton', 'SelectScrollDownButton']) {
    it(`${name} wraps its chevron at 15 px`, () => {
      expect(body(name)).toContain("size-[15px]")
      expect(body(name)).not.toContain("[&_svg:not([class*='size-'])]:size-4")
    })
  }
})
