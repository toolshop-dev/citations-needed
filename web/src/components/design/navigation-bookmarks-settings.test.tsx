import { describe, expect, it, vi } from 'vitest'
import * as dropdown from '@/components/ui/dropdown-menu'

// criterion 1: dropdown menu primitive built on @base-ui/react/menu
describe('criterion 1: ui/dropdown-menu exports', () => {
  it('exports DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem', () => {
    expect(dropdown.DropdownMenu).toBeTypeOf('function')
    expect(dropdown.DropdownMenuTrigger).toBeTypeOf('function')
    expect(dropdown.DropdownMenuContent).toBeTypeOf('function')
    expect(dropdown.DropdownMenuItem).toBeTypeOf('function')
  })
})

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach } from 'vitest'
import { AppHeader, NAV_DESTINATIONS } from '@/components/design/app-header'

afterEach(() => cleanup())

// criterion 2: one destination list, Arguments, Bookmarks, Settings
describe('criterion 2: AppHeader destinations', () => {
  it('lists Arguments, Bookmarks, Settings in that order with labels and hrefs', () => {
    expect(NAV_DESTINATIONS.map((d) => [d.label, d.href])).toEqual([
      ['Arguments', '/arguments'],
      ['Bookmarks', '/bookmarks'],
      ['Settings', '/settings'],
    ])
  })
})

// criterion 3: desktop variant
describe('criterion 3: desktop header', () => {
  it('renders the three destinations as links, with the count and aria-current', () => {
    render(<AppHeader variant="desktop" bookmarkCount={4} current="bookmarks" />)
    expect(screen.getByRole('link', { name: 'Arguments' }).getAttribute('href')).toBe('/arguments')
    const bookmarks = screen.getByRole('link', { name: /Bookmarks/ })
    expect(bookmarks.getAttribute('href')).toBe('/bookmarks')
    expect(bookmarks.textContent).toContain('4')
    expect(bookmarks.getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Arguments' }).getAttribute('aria-current')).toBeNull()
    expect(screen.getByRole('link', { name: 'Settings' }).getAttribute('href')).toBe('/settings')
  })

  it('links the product name to Arguments', () => {
    render(<AppHeader variant="desktop" bookmarkCount={0} />)
    expect(screen.getByRole('link', { name: 'Citations Needed' }).getAttribute('href')).toBe('/arguments')
  })

  it('calls onNavigate with the href when a destination is clicked', () => {
    const onNavigate = vi.fn()
    render(<AppHeader variant="desktop" bookmarkCount={0} onNavigate={onNavigate} />)
    fireEvent.click(screen.getByRole('link', { name: 'Settings' }))
    expect(onNavigate).toHaveBeenCalledWith('/settings')
  })
})

// criterion 4: phone variant opens a menu with the same destinations
describe('criterion 4: phone header menu', () => {
  it('renders a menu trigger and, once opened, the same labels and hrefs', () => {
    render(<AppHeader variant="phone" bookmarkCount={2} />)
    const trigger = screen.getByRole('button', { name: 'Menu' })
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu')
    fireEvent.click(trigger)
    const items = screen.getAllByRole('menuitem')
    expect(items.map((i) => [i.textContent?.trim(), i.getAttribute('href')])).toEqual([
      ['Arguments', '/arguments'],
      ['Bookmarks', '/bookmarks'],
      ['Settings', '/settings'],
    ])
    expect(within(screen.getByRole('menu')).getAllByRole('menuitem')).toHaveLength(3)
  })
})

import { CollapsibleSection } from '@/components/design/collapsible-section'
import { AbstractDisclosure } from '@/components/design/abstract-disclosure'

// criterion 5: collapsible section
describe('criterion 5: CollapsibleSection', () => {
  it('is closed by default: trigger has aria-expanded and aria-controls, body not in the DOM', () => {
    render(
      <CollapsibleSection title="Details">
        <p>Hidden body text</p>
      </CollapsibleSection>,
    )
    const trigger = screen.getByRole('button', { name: 'Details' })
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(trigger.getAttribute('aria-controls')).toBeTruthy()
    expect(screen.queryByText('Hidden body text')).toBeNull()
  })

  it('shows the body once the trigger is clicked', () => {
    render(
      <CollapsibleSection title="Details">
        <p>Hidden body text</p>
      </CollapsibleSection>,
    )
    const trigger = screen.getByRole('button', { name: 'Details' })
    fireEvent.click(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('Hidden body text')).toBeTruthy()
  })
})

// criterion 6: abstract disclosure
describe('criterion 6: AbstractDisclosure', () => {
  const text = 'An abstract about claims and sources.'

  it('is collapsed to about five lines by default, with a toggle', () => {
    render(<AbstractDisclosure abstract={text} />)
    expect(screen.getByText(text).className).toContain('line-clamp-5')
    const toggle = screen.getByRole('button', { name: 'Show abstract' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(toggle)
    expect(screen.getByText(text).className).not.toContain('line-clamp-5')
    expect(screen.getByRole('button', { name: 'Hide abstract' }).getAttribute('aria-expanded')).toBe('true')
  })

  it('shows the no-abstract line and no toggle when abstract is null', () => {
    render(<AbstractDisclosure abstract={null} />)
    expect(screen.getByText('No abstract was returned for this record.')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
})

import { BookmarkNotes } from '@/components/design/bookmark-notes'
import type { Note } from '@/types/bookmarks'

// criterion 7: bookmark notes
describe('criterion 7: BookmarkNotes', () => {
  const notes: Note[] = [
    { id: 'n1', text: 'Older note', savedAt: '2026-11-01T10:00:00Z' },
    { id: 'n2', text: 'Newer note', savedAt: '2026-12-01T10:00:00Z' },
  ]

  it('lists notes newest first, each with a delete action', () => {
    render(<BookmarkNotes notes={notes} onAddNote={vi.fn()} onDeleteNote={vi.fn()} />)
    const texts = screen.getAllByRole('listitem').map((li) => li.textContent ?? '')
    expect(texts[0]).toContain('Newer note')
    expect(texts[1]).toContain('Older note')
    expect(screen.getAllByRole('button', { name: 'Delete note' })).toHaveLength(2)
  })

  it('calls onDeleteNote with the note id', () => {
    const onDeleteNote = vi.fn()
    render(<BookmarkNotes notes={notes} onAddNote={vi.fn()} onDeleteNote={onDeleteNote} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete note' })[0])
    expect(onDeleteNote).toHaveBeenCalledWith('n2')
  })

  it('has a note input and an Add note action that passes the text', () => {
    const onAddNote = vi.fn()
    render(<BookmarkNotes notes={[]} onAddNote={onAddNote} onDeleteNote={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'A new thought' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }))
    expect(onAddNote).toHaveBeenCalledWith('A new thought')
  })

  it('shows an empty line when there are no notes', () => {
    render(<BookmarkNotes notes={[]} onAddNote={vi.fn()} onDeleteNote={vi.fn()} />)
    expect(screen.getByText('No notes yet.')).toBeTruthy()
  })
})

import { BookmarkFilters, NO_FILTERS } from '@/components/design/bookmark-filters'

// criterion 8: bookmark filters
describe('criterion 8: BookmarkFilters', () => {
  const options = {
    arguments: ['Policy reform'],
    claims: ['Pilot schemes reduced costs'],
    evidenceTypes: ['Trial', 'Review'],
  }

  it('shows a select for argument, claim, evidence type and saved date', () => {
    render(<BookmarkFilters value={NO_FILTERS} options={options} onChange={vi.fn()} onClear={vi.fn()} />)
    for (const label of ['Argument', 'Claim', 'Evidence type', 'Saved']) {
      expect(screen.getByRole('combobox', { name: label })).toBeTruthy()
    }
  })

  it('shows Clear filters only when a filter is set, and calls onClear', () => {
    const onClear = vi.fn()
    const { rerender } = render(
      <BookmarkFilters value={NO_FILTERS} options={options} onChange={vi.fn()} onClear={onClear} />,
    )
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull()
    rerender(
      <BookmarkFilters
        value={{ ...NO_FILTERS, evidenceType: 'Trial' }}
        options={options}
        onChange={vi.fn()}
        onClear={onClear}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(onClear).toHaveBeenCalledTimes(1)
  })
})

import { BookmarkRow } from '@/components/design/bookmark-row'
import { BOOKMARK_FIXTURE } from '@/test/bookmark-fixture'

// criterion 9: bookmark row
describe('criterion 9: BookmarkRow', () => {
  it('shows title, authors and year, and For: with the claim truncated to one line', () => {
    render(<BookmarkRow bookmark={BOOKMARK_FIXTURE} selected={false} onSelect={vi.fn()} />)
    const row = screen.getByRole('button', { name: /Pilot schemes in three cities/ })
    expect(row.textContent).toContain('Pilot schemes in three cities')
    expect(row.textContent).toContain('A. Rivera, K. Osei')
    expect(row.textContent).toContain('2024')
    const claim = screen.getByText(`For: ${BOOKMARK_FIXTURE.claimText}`)
    expect(claim.className).toContain('truncate')
  })

  it('marks the selected row with aria-current="true"', () => {
    const { rerender } = render(<BookmarkRow bookmark={BOOKMARK_FIXTURE} selected onSelect={vi.fn()} />)
    expect(screen.getByRole('button').getAttribute('aria-current')).toBe('true')
    rerender(<BookmarkRow bookmark={BOOKMARK_FIXTURE} selected={false} onSelect={vi.fn()} />)
    expect(screen.getByRole('button').getAttribute('aria-current')).toBeNull()
  })

  it('calls onSelect with the bookmark id', () => {
    const onSelect = vi.fn()
    render(<BookmarkRow bookmark={BOOKMARK_FIXTURE} selected={false} onSelect={onSelect} />)
    fireEvent.click(screen.getByRole('button'))
    expect(onSelect).toHaveBeenCalledWith(BOOKMARK_FIXTURE.id)
  })
})
