import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ClaimRow } from '@/components/design/claim-row'

afterEach(() => cleanup())

const base = { text: 'Tea is calming.', evidence: 'source' as const, state: 'flagged' as const }

describe('pen: claim row shows Find reading, not the saved marker', () => {
  it('a claim row with no saved reading offers Find reading and no Reading saved', () => {
    render(<ClaimRow {...base} />)
    expect(screen.getByRole('button', { name: 'Find reading →' })).toBeTruthy()
    expect(screen.queryByText('Reading saved')).toBeNull()
  })
})

describe('pen: selected claim', () => {
  it('a selected claim has a 3 px accent left border and the active-wash fill', () => {
    const { container } = render(<ClaimRow {...base} state="selected" />)
    const row = container.querySelector('[data-slot="claim-row"]') as HTMLElement
    expect(row.className).toContain('border-l-[3px]')
    expect(row.className).toContain('border-l-parchment-accent')
    expect(row.className).toContain('bg-parchment-active-wash')
    expect(row.className).not.toContain('bg-parchment-selected-wash')
  })

  it('a selected claim draws only a 3 px accent left edge and a 1 px accent bottom edge', () => {
    const { container } = render(<ClaimRow {...base} state="selected" />)
    const row = container.querySelector('[data-slot="claim-row"]') as HTMLElement
    const classes = row.className.split(' ')
    expect(classes).toContain('border-l-[3px]')
    expect(classes).toContain('border-l-parchment-accent')
    expect(classes).toContain('border-b-parchment-accent')
    expect(classes).not.toContain('border-t')
    expect(classes).not.toContain('border-r')
  })

  it('an unselected claim has no accent border', () => {
    const { container } = render(<ClaimRow {...base} state="flagged" />)
    const row = container.querySelector('[data-slot="claim-row"]') as HTMLElement
    expect(row.className).not.toContain('border-l-[3px]')
  })

  it('an unselected claim draws only a bottom rule: no top, left or right border', () => {
    const { container } = render(<ClaimRow {...base} state="flagged" />)
    const classes = (container.querySelector('[data-slot="claim-row"]') as HTMLElement).className.split(' ')
    expect(classes).toContain('border-b')
    expect(classes).toContain('border-parchment-rule')
    expect(classes).not.toContain('border')
    expect(classes).not.toContain('border-t')
    expect(classes).not.toContain('border-l')
    expect(classes).not.toContain('border-r')
  })
})

describe('pen: claim row order is heading, evidence and action, note, recency', () => {
  it('lays the children out in that order', () => {
    const { container } = render(
      <ClaimRow {...base} evidence="statistic" note="Give the vacancy rate." recency="recent" onFindReading={() => {}} />,
    )
    const row = container.querySelector('[data-slot="claim-row"]') as HTMLElement
    const kids = [...row.children] as HTMLElement[]
    const at = (needle: string) => kids.findIndex((k) => k.textContent?.includes(needle))
    // The evidence chip and Find reading share the actions row, so they are the same child; recency is its own line.
    expect([at(base.text), at('Statistic needed'), at('Find reading →'), at('Give the vacancy rate.'), at('Needs recent sources')]).toEqual([0, 1, 1, 2, 3])
  })
})

describe('pen: note and recency are 12 px', () => {
  it('the note and the recency line are text-xs, not 13 px', () => {
    render(<ClaimRow {...base} note="Give the vacancy rate." recency="recent" />)
    for (const text of ['Give the vacancy rate.', 'Needs recent sources']) {
      const el = screen.getByText(text)
      expect(el.className).toContain('text-xs')
      expect(el.className).not.toContain('text-[13px]')
    }
  })
})

describe('pen: searching row', () => {
  it('a searching row has the active wash and a 3 px accent left edge', () => {
    const { container } = render(<ClaimRow {...base} state="searching" />)
    const row = container.querySelector('[data-slot="claim-row"]') as HTMLElement
    expect(row.getAttribute('data-state')).toBe('searching')
    expect(row.className).toContain('bg-parchment-active-wash')
    expect(row.className).toContain('border-l-[3px]')
    expect(row.className).toContain('border-l-parchment-accent')
  })
})

describe('pen: unselected statistic row has no accent', () => {
  it('a flagged statistic row has no accent border and no active-wash fill', () => {
    const { container } = render(<ClaimRow {...base} evidence="statistic" state="flagged" />)
    const row = container.querySelector('[data-slot="claim-row"]') as HTMLElement
    expect(row.className).not.toContain('border-l-[3px]')
    expect(row.className).not.toContain('border-l-parchment-accent')
    expect(row.className).not.toContain('border-b-parchment-accent')
    expect(row.className).not.toContain('bg-parchment-active-wash')
  })
})
