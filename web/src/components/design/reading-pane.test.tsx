import { useState } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReadingPane, type ReadingPaneProps } from '@/components/design/reading-pane'
import type { ReadingResult } from '@/components/design/reading-result'

const debug = vi.hoisted(() => ({ on: false }))
vi.mock('@/lib/debug', () => ({
  get SHOW_DEBUG_SOURCES() {
    return debug.on
  },
}))

afterEach(() => cleanup())

function makeResult(overrides: Partial<ReadingResult> = {}): ReadingResult {
  return {
    id: 'w1',
    title: 'Ferry emissions study',
    href: 'https://example.org/w1',
    kind: 'Journal article',
    authors: ['A. Author'],
    year: 2021,
    venue: 'Transport Journal',
    citedBy: 12,
    reason: 'Covers the emissions claim directly.',
    openAccess: true,
    alsoSurfacedFor: [],
    saved: false,
    ...overrides,
  }
}

function makeProps(overrides: Partial<ReadingPaneProps> = {}): ReadingPaneProps {
  return {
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
    fallbackQueries: [],
    onToggleBookmark: vi.fn(),
    ...overrides,
  }
}

describe('criterion 1: inline presentation', () => {
  it('renders an aside with an accessible name and no dialog', () => {
    render(<ReadingPane {...makeProps({ presentation: 'inline' })} />)
    expect(screen.queryByRole('complementary', { name: 'Reading' })).not.toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

// The phone reading is the page's own region under the app header, not a modal: no dialog role, no aria-modal, no portal.
describe('criterion 2: phone presentation', () => {
  it('renders the reading as a page region with its close control inside, not a modal dialog', () => {
    render(<ReadingPane {...makeProps({ presentation: 'dialog' })} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    const region = screen.getByRole('complementary', { name: 'Reading' })
    expect(region.getAttribute('aria-modal')).toBeNull()
    expect(region.contains(screen.getByRole('button', { name: 'Close reading' }))).toBe(true)
  })
})

describe('criterion 3: Escape closes in both presentations', () => {
  it('inline: Escape calls onClose', () => {
    const onClose = vi.fn()
    render(<ReadingPane {...makeProps({ presentation: 'inline', onClose })} />)
    fireEvent.keyDown(screen.getByRole('complementary', { name: 'Reading' }), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('phone: Escape calls onClose', () => {
    const onClose = vi.fn()
    render(<ReadingPane {...makeProps({ presentation: 'dialog', onClose })} />)
    fireEvent.keyDown(screen.getByRole('complementary', { name: 'Reading' }), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

function FocusHost({ presentation }: { presentation: 'inline' | 'dialog' }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Show reading
      </button>
      <ReadingPane {...makeProps({ presentation, open, onClose: () => setOpen(false) })} />
    </>
  )
}

describe('criterion 4: focus on open and close', () => {
  for (const presentation of ['inline', 'dialog'] as const) {
    it(`${presentation}: focus moves to the close control and returns to the opener`, async () => {
      render(<FocusHost presentation={presentation} />)
      const opener = screen.getByRole('button', { name: 'Show reading' })
      opener.focus()
      fireEvent.click(opener)
      // The dialog portal mounts after the click, so focus lands on the next tick.
      const closeName = 'Close reading'
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: closeName })))
      fireEvent.click(screen.getByRole('button', { name: closeName }))
      await waitFor(() => expect(document.activeElement).toBe(opener))
    })
  }
})

describe('criterion 6: heading and context', () => {
  it('shows the label, the claim as heading, and the evidence and recency line', () => {
    render(<ReadingPane {...makeProps({ presentation: 'inline', evidence: 'source', recency: 'Published 2021' })} />)
    expect(screen.queryByText('READING')).not.toBeNull()
    expect(screen.queryByRole('heading', { level: 2, name: 'Ferries cut emissions' })).not.toBeNull()
    expect(screen.queryByText('Source needed')).not.toBeNull()
    expect(screen.queryByText('Published 2021')).not.toBeNull()
  })
})

describe('criterion B: evidence chip, recency on its own line, then a rule', () => {
  it('the chip, the 12px recency and the rule are separate lines in that order, with no divider beside the chip', () => {
    const { container } = render(<ReadingPane {...makeProps({ presentation: 'inline', evidence: 'statistic', recency: 'Published 2021 or later' })} />)
    const aside = container.querySelector('aside') as HTMLElement
    const badge = aside.querySelector('[data-slot="evidence-badge"]') as HTMLElement
    const divider = aside.querySelector('[data-slot="pane-divider"]') as HTMLElement
    const recency = screen.getByText('Published 2021 or later')
    expect(badge.getAttribute('data-evidence')).toBe('statistic')
    expect(badge.textContent).toBe('Statistic needed')
    expect(recency.className).toContain('text-[12px]')
    expect(recency.className).not.toContain('text-[13px]')
    expect(badge.nextElementSibling).toBe(recency)
    expect(recency.nextElementSibling).toBe(divider)
    expect(divider.className).toContain('h-px')
    expect(aside.querySelector('.w-px')).toBeNull()
  })
})

describe('criterion 7: status line', () => {
  it('searching shows the step text and renders no result cards', () => {
    render(
      <ReadingPane
        {...makeProps({
          state: { kind: 'searching', stage: 'searching' },
          results: [makeResult({ title: 'Ferry emissions study' })],
        })}
      />,
    )
    expect(screen.queryByText('Searching OpenAlex…')).not.toBeNull()
    expect(screen.queryByText('Ferry emissions study')).toBeNull()
  })

  it('searching renders the progress panel (role=status) with the three steps and the current stage marked', () => {
    render(<ReadingPane {...makeProps({ state: { kind: 'searching', stage: 'selection' } })} />)
    const panel = screen.getByRole('status')
    const steps = within(panel).getAllByRole('listitem')
    expect(steps.map((s) => s.textContent)).toEqual(['Plan searches', 'Search OpenAlex', 'Choose matches'])
    expect(within(panel).getByText('Choosing the best matches…')).toBeTruthy()
    expect(steps[2].getAttribute('aria-current')).toBe('step')
    expect(steps[0].hasAttribute('aria-current')).toBe(false)
  })

  it('loading a saved reading shows a plain loading line, not a search stage', () => {
    render(<ReadingPane {...makeProps({ state: { kind: 'loading' } })} />)
    expect(screen.getByRole('status').textContent).toBe('Loading the reading…')
    expect(screen.queryByText('Planning searches…')).toBeNull()
    expect(screen.queryByRole('listitem')).toBeNull()
  })

  it('searching shows the panel, not a single step line, so the stage is part of the status', () => {
    const { container } = render(<ReadingPane {...makeProps({ state: { kind: 'searching', stage: 'planning' } })} />)
    expect(container.querySelector('p[role="status"]')).toBeNull()
    expect(screen.getByRole('status').querySelector('ol')).not.toBeNull()
  })

  it('error shows the message and a Try again button that calls onRetry', () => {
    const onRetry = vi.fn()
    render(
      <ReadingPane
        {...makeProps({
          state: { kind: 'error', message: 'Could not find reading: the catalogue did not respond.', onRetry },
        })}
      />,
    )
    expect(screen.queryByText('Could not find reading: the catalogue did not respond.')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})

describe('criterion 8: result cards', () => {
  it('renders up to five cards in the order given', () => {
    const results = Array.from({ length: 7 }, (_, i) => makeResult({ id: `w${i + 1}`, title: `Work ${i + 1}` }))
    render(<ReadingPane {...makeProps({ results })} />)
    const titles = screen.getAllByRole('article').map((card) => card.querySelector('h3')?.textContent?.replace(' ↗', ''))
    expect(titles).toEqual(['Work 1', 'Work 2', 'Work 3', 'Work 4', 'Work 5'])
  })
})

describe('criterion H: thin-result note type', () => {
  it('the note is 14 px semibold ink', () => {
    render(<ReadingPane {...makeProps({ results: [], fallbackQueries: ['ferry emissions cut'] })} />)
    const note = screen.getByText('No strong matches. Try these by hand.')
    expect(note.className).toContain('text-[14px]')
    expect(note.className).toContain('font-semibold')
    expect(note.className).toContain('text-parchment-ink')
  })
})

describe('criterion 9: notices and fallback', () => {
  const fallbackQueries = ['ferry emissions cut', 'ferry electrification study']

  it('fewer than two results: shows the note and the fallback list', () => {
    render(<ReadingPane {...makeProps({ results: [makeResult()], fallbackQueries })} />)
    expect(screen.queryByText('Few strong matches. Try these by hand.')).not.toBeNull()
    expect(screen.queryByRole('link', { name: 'ferry emissions cut' })).not.toBeNull()
  })

  it('zero results: shows the note and the fallback list', () => {
    render(<ReadingPane {...makeProps({ results: [], fallbackQueries })} />)
    expect(screen.queryByText('No strong matches. Try these by hand.')).not.toBeNull()
    expect(screen.queryByRole('link', { name: 'ferry electrification study' })).not.toBeNull()
  })

  it('noRecords: shows the no-records note and the fallback list', () => {
    render(<ReadingPane {...makeProps({ results: [], noRecords: true, fallbackQueries })} />)
    expect(screen.queryByText('No OpenAlex records matched. Try these by hand.')).not.toBeNull()
    expect(screen.queryByRole('link', { name: 'ferry emissions cut' })).not.toBeNull()
  })

  it('two or more results: no note and no fallback list', () => {
    render(<ReadingPane {...makeProps({ results: [makeResult({ id: 'a' }), makeResult({ id: 'b' })], fallbackQueries })} />)
    expect(screen.queryByText(/Try these by hand/)).toBeNull()
    expect(screen.queryByRole('link', { name: 'ferry emissions cut' })).toBeNull()
  })
})

describe('criterion 10: the pane shows the catalogue hint', () => {
  it('includes the library link with libraryHref', () => {
    render(<ReadingPane {...makeProps({ libraryHref: 'https://library.example.org/search' })} />)
    expect(screen.getByRole('link', { name: 'Royal Holloway LibrarySearch' }).getAttribute('href')).toBe('https://library.example.org/search')
  })
})

// The phone reading is a page surface (the pen's Argument · Reading results · Phone): paper fill, in the page flow under the
// app header, with the pen's 10 / 28 top and bottom padding and 16 px gap. It is not fixed to the viewport and does not trap focus.
describe('phone pane is a page surface, not a fixed overlay', () => {
  it('sits in the page flow on the paper fill, with no fixed overlay or modal', () => {
    render(<ReadingPane {...makeProps({ presentation: 'dialog' })} />)
    const region = screen.getByRole('complementary', { name: 'Reading' })
    expect(region.classList.contains('bg-parchment-paper')).toBe(true)
    expect(region.classList.contains('bg-parchment-secondary-paper')).toBe(false)
    for (const cls of ['fixed', 'inset-0', 'z-50', 'h-dvh']) {
      expect(region.classList.contains(cls)).toBe(false)
    }
    expect(region.getAttribute('aria-modal')).toBeNull()
  })

  it('pads the body 10 px top and 28 px bottom with a 16 px gap; the page supplies the 20 px sides', () => {
    const { container } = render(<ReadingPane {...makeProps({ presentation: 'dialog' })} />)
    const body = container.querySelector('aside > div') as HTMLElement
    const tokens = body.className.split(/\s+/)
    expect(tokens).toEqual(expect.arrayContaining(['pt-2.5', 'pb-7', 'gap-4']))
    expect(tokens).not.toContain('px-6')
    expect(tokens).not.toContain('px-5')
  })
})

describe('criterion E: match count', () => {
  const countText = /^\d+ matches?$/

  it('two results: reads "2 matches" in 12 px bold accent, before Search again', () => {
    const results = [makeResult({ id: 'a' }), makeResult({ id: 'b', title: 'Second study' })]
    render(<ReadingPane {...makeProps({ results })} />)
    const count = screen.getByText('2 matches')
    expect(count.className).toContain('text-[12px]')
    expect(count.className).toContain('font-bold')
    expect(count.className).toContain('text-parchment-accent')
    const again = screen.getByRole('button', { name: 'Search again' })
    expect(count.compareDocumentPosition(again) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('one result: reads "1 match"', () => {
    render(<ReadingPane {...makeProps({ results: [makeResult()] })} />)
    expect(screen.getByText('1 match')).toBeTruthy()
  })

  it('counts the cards shown, so more than five results reads "5 matches"', () => {
    const results = Array.from({ length: 7 }, (_, i) => makeResult({ id: `w${i + 1}`, title: `Work ${i + 1}` }))
    render(<ReadingPane {...makeProps({ results })} />)
    expect(screen.getByText('5 matches')).toBeTruthy()
  })

  it('zero results: no match count shows', () => {
    render(<ReadingPane {...makeProps({ results: [] })} />)
    expect(screen.queryByText(countText)).toBeNull()
  })
})

describe('criterion D: phone header close control', () => {
  it('the phone dialog close control is named Close reading, carries data-close-reading, and no Back to claims text exists', () => {
    const onClose = vi.fn()
    const { container } = render(<ReadingPane {...makeProps({ presentation: 'dialog', onClose })} />)
    const region = screen.getByRole('complementary', { name: 'Reading' })
    const close = screen.getByRole('button', { name: 'Close reading' })
    expect(region.contains(close)).toBe(true)
    expect(close.hasAttribute('data-close-reading')).toBe(true)
    expect(screen.queryByText(/Back to claims/)).toBeNull()
    expect(container.textContent).not.toContain('Back to claims')
    fireEvent.click(close)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('criterion C: Search again sits in the results toolbar, not the close row', () => {
  it('the close row holds no Search again button; the toolbar has one before the result cards', () => {
    const results = [makeResult({ id: 'a' }), makeResult({ id: 'b', title: 'Second study' })]
    const onSearchAgain = vi.fn()
    render(<ReadingPane {...makeProps({ presentation: 'inline', results, onSearchAgain })} />)
    const closeRow = screen.getByRole('button', { name: 'Close reading' }).parentElement!.parentElement!
    const again = screen.getByRole('button', { name: 'Search again' })
    expect(closeRow.contains(again)).toBe(false)
    const firstCard = screen.getAllByRole('article')[0]
    expect(again.compareDocumentPosition(firstCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(again)
    expect(onSearchAgain).toHaveBeenCalledTimes(1)
  })
})

// The pen (Reading · Planning searches, Argument · Reading error): Search again is not offered while a search runs or after one fails.
describe('Search again is hidden while searching, loading or on error', () => {
  it('searching: no Search again, no match count', () => {
    render(<ReadingPane {...makeProps({ state: { kind: 'searching', stage: 'planning' } })} />)
    expect(screen.queryByRole('button', { name: 'Search again' })).toBeNull()
  })

  it('error: no Search again, only Try again', () => {
    render(<ReadingPane {...makeProps({ state: { kind: 'error', message: 'Could not find reading.', onRetry: vi.fn() } })} />)
    expect(screen.queryByRole('button', { name: 'Search again' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })
})

// Search again leaves the results row (the pane moves to searching, which hides the row), so the harness makes that real state change.
function SearchAgainHarness({ presentation }: { presentation: 'inline' | 'dialog' }) {
  const [state, setState] = useState<ReadingPaneProps['state']>({ kind: 'ready' })
  const startSearch = () => setState({ kind: 'searching', stage: 'planning' })
  return (
    <ReadingPane
      {...makeProps({
        presentation,
        state,
        results: [makeResult()],
        onSearchAgain: startSearch,
        onSearchAgainWithoutCache: startSearch,
      })}
    />
  )
}

// Focus must not fall to body when the focused Search again button is removed: it moves to the close control, which stays in the pane.
describe('Search again keeps keyboard focus in the pane', () => {
  afterEach(() => {
    debug.on = false
  })

  it.each(['inline', 'dialog'] as const)('%s: after Search again, focus is on the close control', (presentation) => {
    render(<SearchAgainHarness presentation={presentation} />)
    const again = screen.getByRole('button', { name: 'Search again' })
    again.focus()
    fireEvent.click(again)
    expect(screen.queryByRole('button', { name: 'Search again' })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close reading' }))
  })

  it('after Search again without cache, focus is on the close control', () => {
    debug.on = true
    render(<SearchAgainHarness presentation="inline" />)
    const again = screen.getByRole('button', { name: 'Search again without cache' })
    again.focus()
    fireEvent.click(again)
    expect(screen.queryByRole('button', { name: 'Search again without cache' })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close reading' }))
  })
})

// The pen's no-results frames (Argument · Reading none, and no records, both phone): Search again sits under the rule,
// left-aligned, ahead of the library hint, and there is no match count.
describe('Search again with no results: under the rule, left-aligned, ahead of the hint', () => {
  afterEach(() => {
    debug.on = false
  })

  it.each(['inline', 'dialog'] as const)('%s: Search again comes after the divider and before the library hint, with no count', (presentation) => {
    render(<ReadingPane {...makeProps({ presentation, results: [] })} />)
    const again = screen.getByRole('button', { name: 'Search again' })
    const divider = document.querySelector('[data-slot="pane-divider"]')!
    const hint = screen.getByText(/Results come from the OpenAlex scholarly index/)
    expect(divider.compareDocumentPosition(again) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(again.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByText(/^\d+ match(es)?$/)).toBeNull()
  })

  it('the Search again row is not pushed to the right edge', () => {
    render(<ReadingPane {...makeProps({ results: [] })} />)
    const row = screen.getByRole('button', { name: 'Search again' }).parentElement!
    expect(row.className).not.toMatch(/justify-between|justify-end|ml-auto/)
    expect(row.parentElement!.className).toContain('flex-col')
  })

  it('no results, with the debug flag: both Search again buttons sit under the rule', () => {
    debug.on = true
    render(<ReadingPane {...makeProps({ results: [] })} />)
    const again = screen.getByRole('button', { name: 'Search again' })
    const without = screen.getByRole('button', { name: 'Search again without cache' })
    const hint = screen.getByText(/Results come from the OpenAlex scholarly index/)
    expect(again.parentElement).toBe(without.parentElement)
    expect(without.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    debug.on = false
  })
})

// With one or more results the count row holds the match count and Search again, after the hint and before the cards.
describe('Search again with results: the count row, after the hint and before the cards', () => {
  it('one result: the count sits left and Search again right in one row, then the card', () => {
    render(<ReadingPane {...makeProps({ results: [makeResult()] })} />)
    const count = screen.getByText('1 match')
    const again = screen.getByRole('button', { name: 'Search again' })
    const row = count.parentElement!
    expect(row.className).toContain('justify-between')
    expect(row.contains(again)).toBe(true)
    const hint = screen.getByText(/Results come from the OpenAlex scholarly index/)
    const card = screen.getByRole('article')
    expect(hint.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(row.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

// The pen's order: the error message sits above the library hint, with 14 px text.
describe('the error sits above the library hint, in 14 px', () => {
  it('the error message is 14 px destructive ink, and comes before the hint', () => {
    render(<ReadingPane {...makeProps({ state: { kind: 'error', message: 'Could not find reading.', onRetry: vi.fn() } })} />)
    const message = screen.getByText('Could not find reading.')
    expect(message.className).toContain('text-[14px]')
    expect(message.className).toContain('text-parchment-destructive-ink')
    const hint = screen.getByText(/Results come from the OpenAlex scholarly index/)
    expect(message.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('criterion A: pane background is secondary paper', () => {
  it('the inline aside carries bg-parchment-secondary-paper and not bg-parchment-sheet', () => {
    render(<ReadingPane {...makeProps({ presentation: 'inline' })} />)
    const aside = screen.getByRole('complementary', { name: 'Reading' })
    expect(aside.classList.contains('bg-parchment-secondary-paper')).toBe(true)
    expect(aside.classList.contains('bg-parchment-sheet')).toBe(false)
  })
})

describe('issue 199: inline pane fill and label spacing', () => {
  it('the inline aside is at least as tall as its panel', () => {
    render(<ReadingPane {...makeProps({ presentation: 'inline' })} />)
    expect(screen.getByRole('complementary', { name: 'Reading' }).classList.contains('min-h-full')).toBe(true)
  })

  it('the READING label has the pen letter spacing', () => {
    render(<ReadingPane {...makeProps({ presentation: 'inline' })} />)
    expect(screen.getByText('READING').classList.contains('tracking-[1.35px]')).toBe(true)
  })
})

describe('criterion 10: reading pane copy and phone header', () => {
  afterEach(() => {
    debug.on = false
  })

  const stages = { plan: { cached: false, calledAt: '2026-12-10T18:33:00Z' }, select: null }

  it('the toolbar has no Search again without cache button by default', () => {
    render(<ReadingPane {...makeProps()} />)
    expect(screen.queryByRole('button', { name: 'Search again without cache' })).toBeNull()
  })

  it('the Search again without cache button appears only when the debug flag is on', () => {
    debug.on = true
    const onSearchAgainWithoutCache = vi.fn()
    render(<ReadingPane {...makeProps({ onSearchAgainWithoutCache })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Search again without cache' }))
    expect(onSearchAgainWithoutCache).toHaveBeenCalledTimes(1)
  })

  it('shows no Fresh call line unless the debug flag is on', () => {
    const { unmount } = render(<ReadingPane {...makeProps({ stages })} />)
    expect(screen.queryByText(/Fresh call at/)).toBeNull()
    unmount()
    debug.on = true
    render(<ReadingPane {...makeProps({ stages })} />)
    expect(screen.getByText(/^Plan: Fresh call at/)).toBeTruthy()
  })

  it('the phone header shows the Close reading control', () => {
    render(<ReadingPane {...makeProps({ presentation: 'dialog' })} />)
    expect(screen.getByRole('button', { name: 'Close reading' })).toBeTruthy()
  })

  // Whole-token match: a substring would let md:text-[30px] stand in for text-[30px].
  function expectHeading30(className: string) {
    const tokens = className.split(/\s+/)
    expect(tokens).toContain('font-heading')
    expect(tokens).toContain('text-[30px]')
  }

  it('the heading is Source Serif 4 30 px on desktop; on phone the masthead carries the claim, so the pane has no heading', () => {
    const { unmount } = render(<ReadingPane {...makeProps({ presentation: 'dialog' })} />)
    expect(screen.queryByRole('heading')).toBeNull()
    unmount()
    render(<ReadingPane {...makeProps({ presentation: 'inline' })} />)
    const desktop = screen.getByRole('heading', { name: 'Ferries cut emissions' })
    expectHeading30(desktop.className)
  })

  // Guard: a desktop-only size must not pass as the phone size.
  it('fails when only the md: 30 px token is present', () => {
    expect(() => expectHeading30('font-heading md:text-[30px]')).toThrow()
  })
})

// Issue 117, focus on close. When nothing focusable had focus as the pane opened (activeElement is body, as in Safari and
// Firefox after a click on a button), and the claim's row is not on the page, focus goes to the masthead's breadcrumb back link.
describe('issue 117: focus on close falls back to the back link', () => {
  it('lands on the breadcrumb back link when the opener is body and the claim row is absent', () => {
    const tree = (open: boolean) => (
      <>
        <nav aria-label="Breadcrumb">
          <a data-slot="breadcrumb-back" href="#/arguments">Arguments</a>
        </nav>
        <ReadingPane {...makeProps({ open, claimId: '9' })} />
      </>
    )
    const { rerender } = render(tree(true))
    expect(document.activeElement).not.toBe(document.body.querySelector('a'))
    rerender(tree(false))
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Arguments' }))
  })
})

// Round 4 fixes for issue 117. Dialog focus: with focus inside the phone dialog, closing returns focus to the claim row.
describe('issue 117: phone dialog focus returns to the claim row on close', () => {
  it('closing the dialog with focus inside it returns focus to the claim row', async () => {
    const row = <div data-claim-id="1" tabIndex={-1}>Claim row</div>
    const { rerender } = render(
      <>
        {row}
        <ReadingPane {...makeProps({ presentation: 'dialog', open: true, claimId: '1' })} />
      </>,
    )
    const close = await screen.findByRole('button', { name: 'Close reading' })
    await waitFor(() => expect(document.activeElement).toBe(close))
    rerender(
      <>
        {row}
        <ReadingPane {...makeProps({ presentation: 'dialog', open: false, claimId: '1' })} />
      </>,
    )
    expect(document.activeElement).toBe(document.querySelector('[data-claim-id="1"]'))
  })
})

// The opener guard: a live, connected, non-body opener with no claim row on the page gets focus back on close.
describe('issue 117: focus returns to a live opener when the claim row is absent', () => {
  it('closing returns focus to the element that had focus before the pane opened', () => {
    const tree = (open: boolean) => (
      <>
        <button type="button">Opener</button>
        <ReadingPane {...makeProps({ open, claimId: '9' })} />
      </>
    )
    const { rerender } = render(tree(false))
    const opener = screen.getByRole('button', { name: 'Opener' })
    opener.focus()
    rerender(tree(true))
    rerender(tree(false))
    expect(document.activeElement).toBe(opener)
  })
})
