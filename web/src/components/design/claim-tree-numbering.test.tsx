import { cleanup, render } from '@testing-library/react'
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
  it('each claim is one row whose text is exactly the claim, with no number node beside it', () => {
    const { container } = render(<ClaimTree claims={CLAIMS} />)
    const rows = container.querySelectorAll('[data-slot="claim-row"]')
    expect(rows.length).toBe(CLAIMS.length)
    rows.forEach((row, i) => {
      expect(row.textContent?.startsWith(CLAIMS[i].text)).toBe(true)
    })
    // No text node on its own is a number (a sibling "1." label would be one).
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
    const texts: string[] = []
    while (walker.nextNode()) texts.push(walker.currentNode.textContent?.trim() ?? '')
    expect(texts.filter((t) => /^\d+(\.\d+)*[.)]?$/.test(t))).toEqual([])
  })
})
