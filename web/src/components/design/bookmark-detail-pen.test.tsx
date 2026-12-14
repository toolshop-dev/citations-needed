import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BookmarkDetail } from '@/components/design/bookmark-detail'
import { BOOKMARK_FIXTURE } from '@/test/bookmark-fixture'

afterEach(() => cleanup())

// Pen (#57): the bookmark title is accent, not underlined; 33 px on phone, 39 px on desktop.
describe('pen: bookmark detail title', () => {
  it('is not underlined, and sizes 33 px phone and 39 px desktop', () => {
    render(
      <BookmarkDetail
        bookmark={{ ...BOOKMARK_FIXTURE, passages: [], url: 'https://example.org/W1' }}
        onStatusChange={vi.fn()}
        onAddNote={vi.fn()}
        onDeleteNote={vi.fn()}
        onRemove={vi.fn()}
        onOpenBookmark={vi.fn()}
      />,
    )
    const title = screen.getByRole('link', { name: BOOKMARK_FIXTURE.title })
    const tokens = title.className.split(/\s+/)
    expect(tokens).not.toContain('underline')
    expect(tokens).toContain('text-[33px]')
    expect(tokens).toContain('md:text-[39px]')
  })

  it('the external link carries a decorative ↗ outside its accessible name', () => {
    render(
      <BookmarkDetail
        bookmark={{ ...BOOKMARK_FIXTURE, passages: [], url: 'https://example.org/W1' }}
        onStatusChange={vi.fn()}
        onAddNote={vi.fn()}
        onDeleteNote={vi.fn()}
        onRemove={vi.fn()}
        onOpenBookmark={vi.fn()}
      />,
    )
    const link = screen.getByRole('link', { name: BOOKMARK_FIXTURE.title })
    const glyph = link.querySelector('[aria-hidden="true"]')
    expect(glyph?.textContent).toContain('↗')
  })

  it('a bookmark with no safe URL gets the same 33/39 px accent title', () => {
    render(
      <BookmarkDetail
        bookmark={{ ...BOOKMARK_FIXTURE, passages: [], url: '' }}
        onStatusChange={vi.fn()}
        onAddNote={vi.fn()}
        onDeleteNote={vi.fn()}
        onRemove={vi.fn()}
        onOpenBookmark={vi.fn()}
      />,
    )
    const title = screen.getByText(BOOKMARK_FIXTURE.title)
    const tokens = title.className.split(/\s+/)
    expect(tokens).toContain('text-[33px]')
    expect(tokens).toContain('md:text-[39px]')
    expect(tokens).toContain('text-parchment-accent')
  })
})
