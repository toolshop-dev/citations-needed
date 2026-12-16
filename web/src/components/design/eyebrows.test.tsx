import { readFileSync } from 'node:fs'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BookmarkDetail } from '@/components/design/bookmark-detail'
import { BookmarkFilters, NO_FILTERS } from '@/components/design/bookmark-filters'
import { SourceArgumentCard } from '@/components/design/source-argument-card'
import { BOOKMARK_FIXTURE } from '@/test/bookmark-fixture'

// Pen: section eyebrows are 11 px, bold (700), accent, with the pen's literal uppercase text.
afterEach(() => cleanup())

function expectEyebrow(el: HTMLElement) {
  expect(el.className).toContain('text-[11px]')
  expect(el.className).toContain('font-bold')
  expect(el.className).toContain('text-parchment-accent')
  expect(el.className).toContain('uppercase')
}

describe('pen: eyebrows', () => {
  it('SOURCE ARGUMENT labels the source argument card at the pen\'s 10 px in its 28 px toolbar', () => {
    render(<SourceArgumentCard text="The argument." />)
    const label = screen.getByText('SOURCE ARGUMENT')
    expect(label.className).toContain('text-[10px]')
    expect(label.className).toContain('font-bold')
    expect(label.className).toContain('text-parchment-accent')
    expect(label.className).toContain('uppercase')
  })

  it('SAVED READING labels the bookmark detail', () => {
    render(
      <BookmarkDetail
        bookmark={{ ...BOOKMARK_FIXTURE, passages: [] }}
        onStatusChange={vi.fn()}
        onAddNote={vi.fn()}
        onDeleteNote={vi.fn()}
        onRemove={vi.fn()}
        onOpenBookmark={vi.fn()}
      />,
    )
    expectEyebrow(screen.getByText('SAVED READING'))
  })

  it('FILTER SAVED READING heads the bookmark filters', () => {
    render(
      <BookmarkFilters
        value={NO_FILTERS}
        options={{ arguments: [], claims: [], evidenceTypes: [] }}
        onChange={vi.fn()}
        onClear={vi.fn()}
      />,
    )
    expectEyebrow(screen.getByText('FILTER SAVED READING'))
  })
})

describe('pen: eyebrows in page sources', () => {
  const src = (path: string) => readFileSync(`${process.cwd()}/src/${path}`, 'utf8')

  it('LAST UPDATED sits above the list rows, in Inter 11 bold with 1.35 px tracking and accent ink', () => {
    const s = src('pages/AllArgumentsPage.tsx')
    expect(s).toMatch(/<p[^>]*text-\[11px\][^"]*font-bold[^"]*tracking-\[1\.35px\][^"]*text-parchment-accent[^>]*>LAST UPDATED<\/p>/)
    expect(s).not.toContain('WORKSPACE')
    expect(s.indexOf('LAST UPDATED')).toBeLessThan(s.indexOf('<ArgumentRows'))
  })

  it('READING labels the reading pane in the pen style', () => {
    const s = src('components/design/reading-pane.tsx')
    expect(s).toMatch(/text-\[11px\][^"]*font-bold[^"]*text-parchment-accent[^>]*>READING</)
    expect(s).not.toMatch(/>Reading</)
  })
})
