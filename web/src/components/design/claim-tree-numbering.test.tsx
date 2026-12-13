import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ClaimTree } from '@/components/design/claim-tree'
import type { Claim } from '@/lib/claims'

afterEach(() => cleanup())

// Pen: each claim shows its position as a two-digit number (01, 02, 03) in its heading row.
const CLAIMS: Claim[] = [
  { id: 'a', text: 'Housing supply is the main driver of rents', evidence: 'statistic' },
  { id: 'b', text: 'Zoning limits how many homes get built', evidence: 'source' },
  { id: 'c', text: 'Demand is growing faster than supply', evidence: 'counter' },
]

describe('pen: claims are numbered 01 to 03 by position', () => {
  it('each claim shows its two-digit number in a claim-index element, in the same heading row as its text', () => {
    const { container } = render(<ClaimTree claims={CLAIMS} />)
    const indexes = [...container.querySelectorAll('[data-slot="claim-index"]')] as HTMLElement[]
    expect(indexes.map((el) => el.textContent)).toEqual(['01', '02', '03'])
    indexes.forEach((el, i) => {
      expect(el.className).toContain('text-[11px]')
      expect(el.className).toContain('font-bold')
      expect(el.className).toContain('text-parchment-accent')
      expect(el.parentElement?.textContent).toContain(CLAIMS[i].text)
    })
  })

  it('the only bare-number text nodes are the 01, 02, 03 indexes; the claim text carries no number such as "1." or "2.1"', () => {
    const { container } = render(<ClaimTree claims={CLAIMS} />)
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
    const texts: string[] = []
    while (walker.nextNode()) texts.push(walker.currentNode.textContent?.trim() ?? '')
    expect(texts.filter((t) => /^\d+(\.\d+)*[.)]?$/.test(t))).toEqual(['01', '02', '03'])
    const rows = container.querySelectorAll('[data-slot="claim-row"]')
    rows.forEach((row, i) => {
      expect(row.querySelector('p')?.textContent).toBe(CLAIMS[i].text)
    })
  })
})
