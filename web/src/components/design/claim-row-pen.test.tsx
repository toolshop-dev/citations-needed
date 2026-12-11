import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ClaimRow } from '@/components/design/claim-row'

afterEach(() => cleanup())

const base = { text: 'Tea is calming.', evidence: 'source' as const, state: 'flagged' as const }

describe('pen: saved reading marker', () => {
  it('shows "Reading saved" at 12 px in muted ink, as the pen does', () => {
    render(<ClaimRow {...base} readingSaved />)
    const marker = screen.getByText('Reading saved')
    expect(marker.className).toContain('text-xs')
    expect(marker.className).toContain('text-parchment-muted-ink')
    expect(marker.className).not.toContain('text-parchment-positive-ink')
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

  it('an unselected claim has no accent border', () => {
    const { container } = render(<ClaimRow {...base} state="flagged" />)
    const row = container.querySelector('[data-slot="claim-row"]') as HTMLElement
    expect(row.className).not.toContain('border-l-[3px]')
  })
})
