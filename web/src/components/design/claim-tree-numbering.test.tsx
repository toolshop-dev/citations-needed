import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ClaimTree } from '@/components/design/claim-tree'
import type { Claim } from '@/lib/claims'

afterEach(() => cleanup())

// Pen: one flat list of claims. No claim text carries a number such as "1." or "2.1".
const CLAIMS: Claim[] = [
  { id: 'a', text: 'Housing supply is the main driver of rents', evidence: 'statistic' },
  { id: 'b', text: 'Zoning limits how many homes get built', evidence: 'source' },
  { id: 'c', text: 'Demand is growing faster than supply', evidence: 'counter' },
]

describe('pen: claims are a flat, unnumbered list', () => {
  it('no claim text starts with a number, and every claim is one row', () => {
    const { container } = render(<ClaimTree claims={CLAIMS} />)
    for (const claim of CLAIMS) {
      const text = screen.getByText(claim.text)
      expect(text.textContent).toBe(claim.text)
      expect(text.textContent).not.toMatch(/^\s*\d+(\.\d+)*[.)]?\s/)
    }
    const rows = container.querySelectorAll('[data-slot="claim-row"]')
    expect(rows.length).toBe(CLAIMS.length)
    expect(container.textContent ?? '').not.toMatch(/\b\d+\.\d+\b/)
  })
})
