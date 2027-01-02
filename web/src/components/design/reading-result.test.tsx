import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReadingResultCard, type ReadingResult } from '@/components/design/reading-result'

afterEach(() => cleanup())

function makeResult(overrides: Partial<ReadingResult> = {}): ReadingResult {
  return {
    id: 'w1',
    title: 'Ferry emissions study',
    href: 'https://example.org/w1',
    kind: 'Journal article',
    authors: ['A. One', 'B. Two'],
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

function renderCard(result: ReadingResult, onToggleBookmark = vi.fn()) {
  render(<ReadingResultCard {...result} onToggleBookmark={onToggleBookmark} />)
  return onToggleBookmark
}

describe('criterion 12: result title', () => {
  it('is a new-tab link when there is an href', () => {
    renderCard(makeResult())
    const link = screen.getByRole('link', { name: 'Ferry emissions study' })
    expect(link.getAttribute('href')).toBe('https://example.org/w1')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toContain('noopener')
  })

  it('is plain text when there is no href', () => {
    renderCard(makeResult({ href: undefined }))
    expect(screen.queryByRole('link', { name: 'Ferry emissions study' })).toBeNull()
    expect(screen.queryByText('Ferry emissions study')).not.toBeNull()
  })

  it('does not underline the title link (pen: Work title has no underline)', () => {
    renderCard(makeResult())
    const link = screen.getByRole('link', { name: 'Ferry emissions study' })
    expect(link.classList).not.toContain('underline')
  })
})

describe('criterion 13: metadata line', () => {
  it('joins parts with middots and cuts authors to four then et al.', () => {
    renderCard(makeResult({ authors: ['A', 'B', 'C', 'D', 'E'] }))
    expect(screen.queryByText('Journal article · A, B, C, D et al. · 2021 · Transport Journal · 12 citations')).not.toBeNull()
  })

  it('says "1 citation" for one citation, as the bookmark metadata does', () => {
    renderCard(makeResult({ citedBy: 1 }))
    expect(screen.queryByText('Journal article · A. One, B. Two · 2021 · Transport Journal · 1 citation')).not.toBeNull()
    expect(screen.queryByText(/1 citations/)).toBeNull()
  })

  it('keeps "citations" for zero and for other counts', () => {
    renderCard(makeResult({ citedBy: 0 }))
    expect(screen.queryByText('Journal article · A. One, B. Two · 2021 · Transport Journal · 0 citations')).not.toBeNull()
  })

  it('leaves out missing parts instead of showing unknown', () => {
    renderCard(makeResult({ authors: [], year: undefined, venue: undefined, citedBy: undefined }))
    expect(screen.queryByText('Journal article')).not.toBeNull()
    expect(screen.queryByText(/unknown/i)).toBeNull()
  })
})

describe('criterion 14: access labels', () => {
  it('open access uses the positive token and the exact label', () => {
    renderCard(makeResult({ openAccess: true }))
    const label = screen.getByText('Open access (follow the link to the free copy)')
    expect(label.className).toContain('text-parchment-positive-ink')
  })

  it('otherwise uses the muted token and the publisher label', () => {
    renderCard(makeResult({ openAccess: false }))
    const label = screen.getByText('Publisher page (check your access)')
    expect(label.className).toContain('text-parchment-muted-ink')
  })
})

describe('criterion 15: also surfaced for', () => {
  it('lists two or more other claims', () => {
    renderCard(makeResult({ alsoSurfacedFor: ['Claim A', 'Claim B'] }))
    expect(screen.queryByText('Also surfaced for 2 other claims: Claim A, Claim B')).not.toBeNull()
  })

  it('uses the singular for one other claim', () => {
    renderCard(makeResult({ alsoSurfacedFor: ['Claim A'] }))
    expect(screen.queryByText('Also surfaced for 1 other claim: Claim A')).not.toBeNull()
  })

  it('shows nothing when there are none', () => {
    renderCard(makeResult({ alsoSurfacedFor: [] }))
    expect(screen.queryByText(/Also surfaced/)).toBeNull()
  })
})

describe('criterion G: result metadata and also surfaced type', () => {
  it('the metadata line is 11 px', () => {
    renderCard(makeResult())
    const meta = screen.getByText('Journal article · A. One, B. Two · 2021 · Transport Journal · 12 citations')
    expect(meta.className).toContain('text-[11px]')
    expect(meta.className).not.toContain('text-[12px]')
  })

  it('the also surfaced line is 12 px semibold accent', () => {
    renderCard(makeResult({ alsoSurfacedFor: ['Claim A'] }))
    const line = screen.getByText('Also surfaced for 1 other claim: Claim A')
    expect(line.className).toContain('text-[12px]')
    expect(line.className).toContain('font-semibold')
    expect(line.className).toContain('text-parchment-accent')
  })
})

describe('criterion 16: bookmark action', () => {
  it('an unsaved result shows the bookmark icon button, and activating it calls onToggleBookmark with the id', () => {
    const onToggleBookmark = renderCard(makeResult({ saved: false }))
    const toggle = screen.getByRole('button', { name: 'Bookmark: Ferry emissions study' })
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    expect(toggle.querySelector('svg')).not.toBeNull()
    expect(toggle.textContent).toBe('')
    fireEvent.click(toggle)
    expect(onToggleBookmark).toHaveBeenCalledWith('w1')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a saved result shows the pressed bookmark icon button, and activating it removes the bookmark', () => {
    const onToggleBookmark = renderCard(makeResult({ saved: true }))
    const toggle = screen.getByRole('button', { name: 'Remove bookmark: Ferry emissions study' })
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(toggle)
    expect(onToggleBookmark).toHaveBeenCalledWith('w1')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('pen: Reading saved on a saved result', () => {
  it('a saved result shows Reading saved at 12 px in muted ink', () => {
    renderCard(makeResult({ saved: true }))
    const marker = screen.getByText('Reading saved')
    expect(marker.className).toContain('text-xs')
    expect(marker.className).toContain('text-parchment-muted-ink')
  })

  it('an unsaved result does not show Reading saved', () => {
    renderCard(makeResult({ saved: false }))
    expect(screen.queryByText('Reading saved')).toBeNull()
  })
})

describe('criterion 4: pen title and open-access line', () => {
  it('sets the title in Inter 16 px semibold accent, not Source Serif 4', () => {
    renderCard(makeResult())
    const heading = screen.getByRole('heading', { name: 'Ferry emissions study' })
    expect(heading.className).toContain('font-sans')
    expect(heading.className).toContain('text-base')
    expect(heading.className).toContain('font-semibold')
    expect(heading.className).toContain('text-parchment-accent')
    expect(heading.className).not.toContain('font-heading')
  })

  it('sets the open-access line at regular weight', () => {
    renderCard(makeResult({ openAccess: true }))
    const line = screen.getByText('Open access (follow the link to the free copy)')
    expect(line.className).not.toContain('font-semibold')
  })
})
