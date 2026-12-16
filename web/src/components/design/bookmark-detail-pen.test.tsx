import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BookmarkDetail } from '@/components/design/bookmark-detail'
import { BOOKMARK_FIXTURE } from '@/test/bookmark-fixture'

afterEach(() => cleanup())

// Pen (oFLkn phone, xiPHw desktop): the bookmark title is accent, not underlined; 28 px weight 500 on phone, 39 px normal on desktop.
describe('pen: bookmark detail title', () => {
  it('is not underlined, and sizes 28 px weight 500 on phone and 39 px normal on desktop', () => {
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
    expect(tokens).toContain('text-[28px]')
    expect(tokens).toContain('font-medium')
    expect(tokens).toContain('md:text-[39px]')
    expect(tokens).toContain('md:font-normal')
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

  it('a bookmark with no safe URL gets the same 28/39 px accent title', () => {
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
    expect(tokens).toContain('text-[28px]')
    expect(tokens).toContain('md:text-[39px]')
    expect(tokens).toContain('text-parchment-accent')
  })
})

// Pen "Bookmarks · detail · Phone" (oFLkn): the title is 28 px weight 500 on phone, and the provenance is closed.
describe('pen state: Bookmarks · detail · Phone (oFLkn)', () => {
  it('pen: Bookmarks · detail · Phone (oFLkn)', () => {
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
    expect(title.className).toContain('text-[28px]')
    expect(title.className).toContain('font-medium')
    const provenance = screen.getByRole('button', { name: 'How this was found' })
    expect(provenance.getAttribute('aria-expanded')).toBe('false')
    // The provenance block is part of the detail screen, not a separate panel.
    expect(screen.getByRole('article').contains(provenance)).toBe(true)
    expect(screen.getByRole('button', { name: 'Remove bookmark' })).toBeTruthy()
  })
})
