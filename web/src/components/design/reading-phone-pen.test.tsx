import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReadingPane, ReadingWorkspace, type ReadingPaneProps } from '@/components/design/reading-pane'
import type { ReadingResult } from '@/components/design/reading-result'

afterEach(() => cleanup())

const classTokens = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)

function result(id: string): ReadingResult {
  return {
    id,
    title: `Work ${id}`,
    href: `https://example.org/${id}`,
    kind: 'Journal article',
    authors: ['A. Author'],
    year: 2021,
    reason: 'Covers the claim.',
    openAccess: true,
    alsoSurfacedFor: [],
    saved: false,
  }
}

function paneProps(overrides: Partial<ReadingPaneProps> = {}): ReadingPaneProps {
  return {
    claimText: 'Ferries cut emissions',
    evidence: 'source',
    presentation: 'inline',
    open: true,
    onClose: vi.fn(),
    onSearchAgain: vi.fn(),
    onSearchAgainWithoutCache: vi.fn(),
    libraryHref: 'https://example.org/library',
    state: { kind: 'ready' },
    results: [],
    fallbackQueries: [],
    onToggleBookmark: vi.fn(),
    ...overrides,
  }
}

function Host({ presentation }: { presentation: 'inline' | 'dialog' }) {
  const [paneOpen, setPaneOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setPaneOpen(true)}>Open pane</button>
      <button type="button" onClick={() => setPaneOpen(false)}>Close pane</button>
      <ReadingWorkspace
        paneOpen={paneOpen}
        presentation={presentation}
        source={<div>Source</div>}
        tree={<div data-testid="tree">Claim tree</div>}
        pane={<div data-testid="pane">Pane</div>}
      />
    </>
  )
}

// The pen's Argument · Reading results · Phone (PMhbh): the reading is the page. The source and the claims are hidden
// while it is open, and the claim tree stays mounted so it keeps its state and the focus hand-back finds its row.
describe('phone: the reading takes the page while it is open', () => {
  it('hides the source and the claims while the pane shows, keeps the tree mounted, and shows them again on close', () => {
    render(<Host presentation="dialog" />)
    const tree = screen.getByTestId('tree')
    const workspace = tree.parentElement as HTMLElement
    const track = screen.getByText('Source').closest('[data-slot="source-track"]') as HTMLElement
    expect(workspace.hasAttribute('hidden')).toBe(false)
    expect(track.hasAttribute('hidden')).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'Open pane' }))
    expect(screen.getByTestId('pane')).toBeTruthy()
    expect(workspace.hasAttribute('hidden')).toBe(true)
    expect(track.hasAttribute('hidden')).toBe(true)
    expect(screen.getByTestId('tree')).toBe(tree)

    fireEvent.click(screen.getByRole('button', { name: 'Close pane' }))
    expect(screen.queryByTestId('pane')).toBeNull()
    expect(workspace.hasAttribute('hidden')).toBe(false)
    expect(track.hasAttribute('hidden')).toBe(false)
  })
})

describe('pen: result spacing by surface', () => {
  const results = [result('a'), result('b')]

  it('desktop: the result cards sit 12 px apart in a results slot', () => {
    render(<ReadingPane {...paneProps({ results })} />)
    const slot = screen.getAllByRole('article')[0].parentElement as HTMLElement
    expect(classTokens(slot)).toEqual(expect.arrayContaining(['flex', 'flex-col', 'gap-3']))
  })

  it('phone: the result cards sit 16 px apart, as the pen\'s phone content column does', () => {
    render(<ReadingPane {...paneProps({ presentation: 'dialog', results })} />)
    const slot = screen.getAllByRole('article')[0].parentElement as HTMLElement
    expect(classTokens(slot)).toEqual(expect.arrayContaining(['flex', 'flex-col', 'gap-4']))
  })
})
