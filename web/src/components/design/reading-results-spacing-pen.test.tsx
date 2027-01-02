import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReadingWorkspace, ReadingPane, type ReadingPaneProps } from '@/components/design/reading-pane'
import { ClaimTree } from '@/components/design/claim-tree'
import { ClaimRow } from '@/components/design/claim-row'
import type { Claim } from '@/lib/claims'

afterEach(() => cleanup())

const classTokens = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)

// Pen: Argument · Reading results · Desktop (A4jsw5). Split workspace 1240 wide, claim workspace 792
// with padding [24,32,40,32] and gap 15, reading pane 476 wide with gap 14, padding [24,24,36,24] and
// a 1 px $parchment-rule left stroke. Claims area gap 12. Claim rows (instances of bz2kD) padding 12, gap 7.

describe('pen: reading results spacing (desktop split)', () => {
  it('reserves the pane at 35% of the row, capped at the pen\'s 476 px', () => {
    render(<ReadingWorkspace source={<div>source</div>} tree={<div>tree</div>} pane={<div>pane</div>} paneOpen presentation="inline" />)
    const column = screen.getByText('pane').parentElement as HTMLElement
    expect(classTokens(column)).toEqual(expect.arrayContaining(['lg:w-[35cqw]', 'lg:max-w-[476px]']))
    expect(classTokens(column)).not.toContain('max-w-[45%]')
  })

  // Issue 117: the claims take the HSSc8 / UhWnC padding [28, 28, 32, 28] (top, inset, bottom), gap 15.
  it('pads the claim workspace 28 / 28 / 32 / 28, with the source column beside it', () => {
    render(<ReadingWorkspace source={<div>source</div>} tree={<div>tree</div>} pane={<div>pane</div>} paneOpen presentation="inline" />)
    const claimColumn = screen.getByText('tree').parentElement as HTMLElement
    expect(classTokens(claimColumn)).toEqual(expect.arrayContaining(['pt-[28px]', 'px-[28px]', 'pb-8', 'gap-[15px]']))
  })

  it('the reading pane keeps its 1 px $parchment-rule left rule and no other edge', () => {
    render(<ReadingWorkspace source={<div>source</div>} tree={<div>tree</div>} pane={<div>pane</div>} paneOpen presentation="inline" />)
    const column = screen.getByText('pane').parentElement as HTMLElement
    expect(classTokens(column)).toEqual(expect.arrayContaining(['border-l', 'border-parchment-rule']))
    expect(classTokens(column).filter((t) => /^border-[trb]/.test(t))).toEqual([])
  })
})

describe('pen: reading pane padding and gap (inline)', () => {
  const props: ReadingPaneProps = {
    claimText: 'Ferries cut emissions',
    evidence: 'source',
    recency: 'Published 2021',
    presentation: 'inline',
    open: true,
    onClose: vi.fn(),
    onSearchAgain: vi.fn(),
    onSearchAgainWithoutCache: vi.fn(),
    libraryHref: 'https://example.org/library',
    state: { kind: 'ready' },
    results: [],
    noRecords: false,
    fallbackQueries: [],
    onToggleBookmark: vi.fn(),
  } as ReadingPaneProps

  it('pads the pane body 24 / 24 / 36 / 24 with a 14 px gap, not 16 px all round', () => {
    const { container } = render(<ReadingPane {...props} />)
    const body = container.querySelector('aside > div') as HTMLElement
    const tokens = classTokens(body)
    expect(tokens).toEqual(expect.arrayContaining(['pt-6', 'px-6', 'pb-9', 'gap-[14px]']))
    expect(tokens).not.toContain('p-4')
    expect(tokens).not.toContain('gap-3')
  })
})

describe('pen: claims area spacing', () => {
  const claims: Claim[] = [
    { id: 'a', text: 'Claim A', evidence: 'statistic' },
    { id: 'b', text: 'Claim B', evidence: 'logic-gap' },
  ]

  it('the claims list has a 12 px gap between rows', () => {
    const { container } = render(<ClaimTree claims={claims} />)
    expect(classTokens(container.querySelector('[data-slot="claim-tree"]') as HTMLElement)).toContain('gap-3')
  })

  it('a claim row is a sheet fill with 12 px padding all round, a bottom rule only, and a 7 px internal gap', () => {
    const { container } = render(<ClaimRow text="Tea is calming." evidence="source" state="flagged" />)
    const tokens = classTokens(container.querySelector('[data-slot="claim-row"]') as HTMLElement)
    expect(tokens).toEqual(expect.arrayContaining(['p-3', 'gap-[7px]', 'border-b', 'border-parchment-rule', 'bg-parchment-sheet']))
    expect(tokens).not.toContain('py-3')
    expect(tokens).not.toContain('border')
    expect(tokens).not.toContain('border-t')
    expect(tokens).not.toContain('bg-card')
  })
})
