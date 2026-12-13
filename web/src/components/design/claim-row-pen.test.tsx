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
    expect(classes).toContain('border-t-0')
    expect(classes).toContain('border-r-0')
  })

  it('an unselected claim has no accent border', () => {
    const { container } = render(<ClaimRow {...base} state="flagged" />)
    const row = container.querySelector('[data-slot="claim-row"]') as HTMLElement
    expect(row.className).not.toContain('border-l-[3px]')
  })
})
