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
    evidence: 'Peer-reviewed study',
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

describe('criterion 2: phone presentation', () => {
  it('renders a modal dialog with its close control inside', () => {
    render(<ReadingPane {...makeProps({ presentation: 'dialog' })} />)
    const dialog = screen.getByRole('dialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(dialog.contains(screen.getByRole('button', { name: '← Back to claims' }))).toBe(true)
  })
})

describe('criterion 3: Escape closes in both presentations', () => {
  it('inline: Escape calls onClose', () => {
    const onClose = vi.fn()
    render(<ReadingPane {...makeProps({ presentation: 'inline', onClose })} />)
    fireEvent.keyDown(screen.getByRole('complementary', { name: 'Reading' }), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('dialog: Escape calls onClose', () => {
    const onClose = vi.fn()
    render(<ReadingPane {...makeProps({ presentation: 'dialog', onClose })} />)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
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
      const closeName = presentation === 'dialog' ? '← Back to claims' : '× Close'
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: closeName })))
      fireEvent.click(screen.getByRole('button', { name: closeName }))
      await waitFor(() => expect(document.activeElement).toBe(opener))
    })
  }
})

describe('criterion 6: heading and context', () => {
  it('shows the label, the claim as heading, and the evidence and recency line', () => {
    render(<ReadingPane {...makeProps({ presentation: 'inline', evidence: 'Peer-reviewed study', recency: 'Published 2021' })} />)
    expect(screen.queryByText('READING')).not.toBeNull()
    expect(screen.queryByRole('heading', { level: 2, name: 'Ferries cut emissions' })).not.toBeNull()
    expect(screen.queryByText('Peer-reviewed study · Published 2021')).not.toBeNull()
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

describe('focus trap in the phone dialog (jsdom limits apply)', () => {
  it('keeps focus inside the dialog and wraps Tab from the last control to the first', async () => {
    render(<FocusHost presentation="dialog" />)
    fireEvent.click(screen.getByRole('button', { name: 'Show reading' }))
    const dialog = await waitFor(() => screen.getByRole('dialog'))
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))

    // Tabbable controls inside the dialog, skipping base-ui's focus-guard spans.
    const controls = Array.from(dialog.querySelectorAll<HTMLElement>('button, a[href]'))
    const first = controls[0]
    const last = controls[controls.length - 1]
    expect(first).not.toBe(last)

    // jsdom does not move focus on Tab, so simulate the browser step: Tab from
    // the last control lands on the focus guard after the dialog, and the
    // guard hands focus back to the first control.
    last.focus()
    const guards = Array.from(document.querySelectorAll<HTMLElement>('[data-base-ui-focus-guard]'))
    const endGuard = guards[guards.length - 1]
    endGuard.focus()
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))
    expect(document.activeElement).toBe(first)
  })
})

describe('phone pane is a full-screen surface', () => {
  it('the dialog fills the viewport, scrolls, and has a parchment background', () => {
    render(<ReadingPane {...makeProps({ presentation: 'dialog' })} />)
    const dialog = screen.getByRole('dialog')
    for (const cls of ['fixed', 'inset-0', 'overflow-y-auto', 'w-full']) {
      expect(dialog.classList.contains(cls)).toBe(true)
    }
    expect(dialog.classList.contains('h-full') || dialog.classList.contains('h-dvh')).toBe(true)
    expect(dialog.classList.contains('bg-parchment-sheet') || dialog.classList.contains('bg-parchment-paper')).toBe(true)
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(dialog.getAttribute('aria-label')).toBe('Reading')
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

  it('the phone header shows the back action, not the close icon', () => {
    render(<ReadingPane {...makeProps({ presentation: 'dialog' })} />)
    expect(screen.getByRole('button', { name: '← Back to claims' })).toBeTruthy()
  })

  it('the phone heading is Source Serif 4 30 px, the desktop heading 18 px', () => {
    const { unmount } = render(<ReadingPane {...makeProps({ presentation: 'dialog' })} />)
    const phone = screen.getByRole('heading', { name: 'Ferries cut emissions' })
    expect(phone.className).toContain('font-heading')
    expect(phone.className).toContain('text-[30px]')
    unmount()
    render(<ReadingPane {...makeProps({ presentation: 'inline' })} />)
    expect(screen.getByRole('heading', { name: 'Ferries cut emissions' }).className).toContain('text-[18px]')
  })
})
