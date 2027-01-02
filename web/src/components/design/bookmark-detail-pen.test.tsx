import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BookmarkDetail } from '@/components/design/bookmark-detail'
import { BOOKMARK_FIXTURE } from '@/test/bookmark-fixture'

afterEach(() => cleanup())

const handlers = () => ({
  onStatusChange: vi.fn(),
  onAddNote: vi.fn(),
  onDeleteNote: vi.fn(),
  onRemove: vi.fn(),
  onOpenBookmark: vi.fn(),
})

// Pen (xiPHw desktop): the work title is 39 px, normal weight, in the accent, with no arrow. It is a link with a safe URL.
describe('pen: bookmark detail title on desktop', () => {
  it('is a plain 39 px accent link with no arrow and no underline', () => {
    render(<BookmarkDetail bookmark={{ ...BOOKMARK_FIXTURE, passages: [], url: 'https://example.org/W1' }} layout="split" {...handlers()} />)
    const link = screen.getByRole('link', { name: BOOKMARK_FIXTURE.title })
    expect(link.textContent).toBe(BOOKMARK_FIXTURE.title)
    expect(link.querySelector('[aria-hidden="true"]')).toBeNull()
    expect(link.className).not.toContain('underline')
    const size = link.parentElement as HTMLElement
    const tokens = size.className.split(/\s+/)
    expect(tokens).toContain('text-[39px]')
    expect(tokens).toContain('font-normal')
    expect(tokens).toContain('text-parchment-accent')
    expect(tokens).not.toContain('md:text-[39px]')
  })

  it('a bookmark with no safe URL shows the same 39 px accent title as plain text', () => {
    render(<BookmarkDetail bookmark={{ ...BOOKMARK_FIXTURE, passages: [], url: '' }} layout="split" {...handlers()} />)
    expect(screen.queryByRole('link', { name: BOOKMARK_FIXTURE.title })).toBeNull()
    // With no link, the title is the text of its own 39 px paragraph.
    const title = screen.getByText(BOOKMARK_FIXTURE.title)
    expect(title.tagName).toBe('P')
    expect(title.className.split(/\s+/)).toEqual(expect.arrayContaining(['text-[39px]', 'text-parchment-accent']))
  })
})

// Pen oFLkn (phone): the title and metadata are in the page masthead, so the detail starts at the access line.
describe('pen state: Bookmarks · detail · Phone (oFLkn)', () => {
  it('has no title in the detail, starts at the access line, and keeps the provenance closed', () => {
    render(<BookmarkDetail bookmark={{ ...BOOKMARK_FIXTURE, passages: [], url: 'https://example.org/W1' }} layout="stack" {...handlers()} />)
    expect(screen.queryByRole('link', { name: BOOKMARK_FIXTURE.title })).toBeNull()
    expect(screen.queryByText('SAVED READING')).toBeNull()
    const article = screen.getByRole('article')
    expect(article.firstElementChild?.textContent).toBe('Open access (follow the link to the free copy)')
    const provenance = screen.getByRole('button', { name: 'How this was found' })
    expect(provenance.getAttribute('aria-expanded')).toBe('false')
    expect(article.contains(provenance)).toBe(true)
    expect(screen.getByRole('button', { name: 'Remove bookmark' })).toBeTruthy()
  })
})
