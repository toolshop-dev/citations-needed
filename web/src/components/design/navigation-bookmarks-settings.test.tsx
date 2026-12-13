import { afterEach, describe, expect, it, vi } from 'vitest'
import * as dropdown from '@/components/ui/dropdown-menu'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { AppHeader, NAV_DESTINATIONS } from '@/components/design/app-header'
import { CollapsibleSection } from '@/components/design/collapsible-section'
import { AbstractDisclosure } from '@/components/design/abstract-disclosure'
import { BookmarkNotes } from '@/components/design/bookmark-notes'
import type { CrossReference, Note, ProvenanceRecord } from '@/types/bookmarks'
import { BookmarkFilters, NO_FILTERS } from '@/components/design/bookmark-filters'
import { BookmarkRow } from '@/components/design/bookmark-row'
import { BOOKMARK_FIXTURE, BOOKMARK_LIST } from '@/test/bookmark-fixture'
import { NOT_RECORDED, ProvenanceDisclosure } from '@/components/design/provenance-disclosure'
import { ProvenanceCrossReferences } from '@/components/design/provenance-cross-references'
import { BookmarkDetail } from '@/components/design/bookmark-detail'
import { BookmarksView } from '@/components/design/bookmarks-view'
import { SettingsStageRow, EFFORT_OPTIONS } from '@/components/design/settings-stage-row'

// criterion 1: dropdown menu primitive built on @base-ui/react/menu
describe('criterion 1: ui/dropdown-menu exports', () => {
  it('exports DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem', () => {
    expect(dropdown.DropdownMenu).toBeTypeOf('function')
    expect(dropdown.DropdownMenuTrigger).toBeTypeOf('function')
    expect(dropdown.DropdownMenuContent).toBeTypeOf('function')
    expect(dropdown.DropdownMenuItem).toBeTypeOf('function')
  })
})


afterEach(() => cleanup())

// criterion 2: one destination list shared by the desktop nav and the phone menu.
// The pen's header lists only Arguments and Bookmarks; the user chose to keep a Settings nav link (fix round 2, item A).
describe('criterion 2: AppHeader destinations', () => {
  it('lists Arguments, Bookmarks and Settings, in that order, with labels and hrefs', () => {
    expect(NAV_DESTINATIONS.map((d) => [d.label, d.href])).toEqual([
      ['Arguments', '/arguments'],
      ['Bookmarks', '/bookmarks'],
      ['Settings', '/settings'],
    ])
  })

  it('keeps a Settings nav link in the header nav, pointing at the settings page', () => {
    render(<AppHeader variant="desktop" bookmarkCount={0} />)
    const settings = screen.getByRole('link', { name: 'Settings' })
    expect(settings.getAttribute('href')).toBe('/settings')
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
  })

  it('links the product name to Arguments', () => {
    render(<AppHeader variant="desktop" bookmarkCount={0} />)
    expect(screen.getByRole('link', { name: 'Citations Needed' }).getAttribute('href')).toBe('/arguments')
  })

  it('calls onNavigate with the href when a destination is clicked', () => {
    const onNavigate = vi.fn()
    render(<AppHeader variant="desktop" bookmarkCount={0} onNavigate={onNavigate} />)
    fireEvent.click(screen.getByRole('link', { name: /Bookmarks/ }))
    expect(onNavigate).toHaveBeenCalledWith('/bookmarks')
  })

})

// pen parity for the header (App header / desktop, Product home)
const classTokens = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)
const expectTokens = (el: Element, tokens: string[]) => {
  for (const t of tokens) expect(classTokens(el), `missing ${t}`).toContain(t)
}

// pen parity 7: header height and gutters
describe('pen parity 7: header bar', () => {
  it('desktop: 60px high with 40px side padding and a 12px gap', () => {
    render(<AppHeader variant="desktop" bookmarkCount={0} />)
    expectTokens(screen.getByRole('banner'), ['h-[60px]', 'px-10', 'gap-3'])
  })

  it('phone: 20px side padding', () => {
    render(<AppHeader variant="phone" bookmarkCount={0} />)
    expectTokens(screen.getByRole('banner'), ['px-5'])
  })
})

// pen parity 8: navigation spacing
describe('pen parity 8: desktop navigation gap', () => {
  it('uses a 24px gap between destinations', () => {
    render(<AppHeader variant="desktop" bookmarkCount={0} />)
    expectTokens(screen.getByRole('navigation', { name: 'Main' }), ['gap-6'])
  })
})

// pen parity 9: current destination
describe('pen parity 9: current destination', () => {
  it('is bold in the accent ink with no underline', () => {
    render(<AppHeader variant="desktop" bookmarkCount={4} current="bookmarks" />)
    const current = screen.getByRole('link', { name: /Bookmarks/ })
    expectTokens(current, ['font-bold', 'text-parchment-accent'])
    expect(classTokens(current)).not.toContain('underline')
    expect(classTokens(current).some((t) => t.endsWith(':underline'))).toBe(false)
  })
})

// pen parity 10: other destinations
describe('pen parity 10: other destinations', () => {
  it('are medium weight in the muted ink', () => {
    render(<AppHeader variant="desktop" bookmarkCount={4} current="bookmarks" />)
    for (const name of ['Arguments']) {
      expectTokens(screen.getByRole('link', { name: new RegExp(name) }), ['font-medium', 'text-parchment-muted-ink'])
    }
  })
})

// pen parity 11: count chip
describe('pen parity 11: bookmark count chip', () => {
  it('is a small accent chip on the count wash', () => {
    render(<AppHeader variant="desktop" bookmarkCount={4} current="arguments" />)
    const chip = screen.getByRole('link', { name: /Bookmarks/ }).querySelector('span') as HTMLElement
    expect(chip.textContent).toBe('4')
    expectTokens(chip, ['bg-parchment-count-wash', 'rounded-[4px]', 'px-1.5', 'py-[3px]', 'text-[11px]', 'text-parchment-accent'])
  })
})

// pen parity 12: brand
describe('pen parity 12: brand', () => {
  it('shows the exported compact lockup as the brand, with no book icon or Source Serif 4 wordmark', () => {
    render(<AppHeader variant="desktop" bookmarkCount={0} />)
    const brand = screen.getByRole('link', { name: 'Citations Needed' })
    expectTokens(brand, ['flex', 'items-center'])
    expect(brand.querySelectorAll('svg')).toHaveLength(0)
    const lockup = brand.querySelector('img')
    expect(lockup?.getAttribute('src')).toContain('OlrYT.svg')
    expect(lockup?.getAttribute('alt')).toBe('Citations Needed')
    expect(brand.querySelector('span')).toBeNull()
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
      ['Bookmarks  ·  2', '/bookmarks'],
      ['Settings', '/settings'],
    ])
    // The visible text keeps the pen's separator; the accessible name must read the count as a separate word.
    expect(screen.getByRole('menuitem', { name: 'Bookmarks 2' }).getAttribute('href')).toBe('/bookmarks')
    expect(within(screen.getByRole('menu')).getAllByRole('menuitem')).toHaveLength(3)
  })
})

// issue 95 A7: the phone menu keeps Settings. The pen's menu lists only Arguments and Bookmarks,
// so this is a known deviation from the pen (decided earlier), not a regression.
describe('issue 95 A7: phone menu keeps Settings (known deviation from the pen)', () => {
  it('lists Settings as the third destination in the phone menu', () => {
    render(<AppHeader variant="phone" bookmarkCount={0} />)
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    const settings = within(screen.getByRole('menu')).getByRole('menuitem', { name: 'Settings' })
    expect(settings.getAttribute('href')).toBe('/settings')
  })
})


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
    const toggle = screen.getByRole('button', { name: /Show full abstract/ })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(toggle)
    expect(screen.getByText(text).className).not.toContain('line-clamp-5')
    expect(screen.getByRole('button', { name: /Hide full abstract/ }).getAttribute('aria-expanded')).toBe('true')
  })

  it('shows the no-abstract line and no toggle when abstract is null', () => {
    render(<AbstractDisclosure abstract={null} />)
    expect(screen.getByText('No abstract was returned for this record.')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
})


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


// criterion 8: bookmark filters
describe('criterion 8: BookmarkFilters', () => {
  const options = {
    arguments: ['Policy reform'],
    claims: ['Pilot schemes reduced costs'],
    evidenceTypes: ['Trial', 'Review'],
  }

  it('shows a select for argument, claim, evidence type and saved date', () => {
    render(<BookmarkFilters value={NO_FILTERS} options={options} onChange={vi.fn()} onClear={vi.fn()} />)
    for (const label of ['Argument', 'Claim', 'Evidence type', 'Date saved']) {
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


// criterion 10: provenance disclosure
describe('criterion 10: ProvenanceDisclosure', () => {
  const p = BOOKMARK_FIXTURE.provenance as ProvenanceRecord
  const refs = BOOKMARK_FIXTURE.crossReferences as CrossReference
  const renderOpen = (provenance: ProvenanceRecord | null = p) => {
    render(<ProvenanceDisclosure provenance={provenance} crossReferences={refs} onOpenBookmark={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'How this was found' }))
  }

  it('is a collapsed section titled "How this was found", closed by default', () => {
    render(<ProvenanceDisclosure provenance={p} crossReferences={refs} onOpenBookmark={vi.fn()} />)
    const trigger = screen.getByRole('button', { name: 'How this was found' })
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText(p.why)).toBeNull()
  })

  it('when open, shows the parts in the specified order', () => {
    renderOpen()
    const body = document.body.textContent ?? ''
    const markers = [
      p.why,
      p.claimPath.join(' > '),
      'statistic; recent',
      p.gapNote,
      p.subClaims?.[0] ?? '',
      p.queries[0],
      p.candidates[0].title,
      'Search planning claude-haiku-5-5, low effort',
      'Saved 2026-11-03',
      'Surfaced for 2 claims',
    ]
    const positions = markers.map((m) => {
      const at = body.indexOf(m)
      expect(at, `missing: ${m}`).toBeGreaterThanOrEqual(0)
      return at
    })
    expect(positions).toEqual([...positions].sort((a, b) => a - b))
  })

  it('marks the chosen candidate', () => {
    renderOpen()
    const chosen = screen.getByText(p.candidates[0].title).closest('li')
    expect(chosen?.textContent).toContain('Chosen')
    expect(screen.getByText(p.candidates[1].title).closest('li')?.textContent).not.toContain('Chosen')
  })

  it('keeps the argument text collapsed inside the section, behind its own toggle', () => {
    renderOpen()
    expect(screen.queryByText(p.argumentText)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Argument text at time of saving' }))
    expect(screen.getByText(p.argumentText)).toBeTruthy()
  })

  it('says "Not recorded for this bookmark" for each part when the bookmark has no provenance', () => {
    renderOpen(null)
    expect(screen.getAllByText(NOT_RECORDED).length).toBeGreaterThanOrEqual(8)
    expect(document.body.textContent).not.toContain('unknown')
  })
})


// criterion 11: cross-references
describe('criterion 11: ProvenanceCrossReferences', () => {
  const refs = BOOKMARK_FIXTURE.crossReferences as CrossReference

  it('lists the surfaced claims, marking the selected one and this bookmark claim', () => {
    render(<ProvenanceCrossReferences crossReferences={refs} onOpenBookmark={vi.fn()} />)
    expect(screen.getByText('Surfaced for 2 claims:')).toBeTruthy()
    const current = screen.getByText('Pilot schemes reduced costs for councils').closest('li')
    expect(current?.textContent).toContain('this bookmark')
    expect(current?.textContent).toContain('selected')
    const other = screen.getByText('Uptake depends on local engagement').closest('li')
    expect(other?.textContent).not.toContain('selected')
    expect(other?.textContent).not.toContain('this bookmark')
  })

  it('lists other bookmarks of the work, and each opens that bookmark', () => {
    const onOpenBookmark = vi.fn()
    render(<ProvenanceCrossReferences crossReferences={refs} onOpenBookmark={onOpenBookmark} />)
    expect(screen.getByText('Also bookmarked for:')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Savings lasted beyond year one' }))
    expect(onOpenBookmark).toHaveBeenCalledWith('bm-9')
  })

  it('says so when there are no other bookmarks', () => {
    render(
      <ProvenanceCrossReferences
        crossReferences={{ ...refs, otherBookmarks: [] }}
        onOpenBookmark={vi.fn()}
      />,
    )
    expect(screen.getByText('Also bookmarked for:')).toBeTruthy()
    expect(screen.getByText('No other bookmarks for this work.')).toBeTruthy()
  })
})


// criterion 12: bookmark detail order and actions
describe('criterion 12: BookmarkDetail', () => {
  const b = BOOKMARK_FIXTURE
  const renderDetail = (extra: Partial<Parameters<typeof BookmarkDetail>[0]> = {}) => {
    const props = {
      bookmark: b,
      onStatusChange: vi.fn(),
      onAddNote: vi.fn(),
      onDeleteNote: vi.fn(),
      onRemove: vi.fn(),
      onOpenBookmark: vi.fn(),
      ...extra,
    }
    render(<BookmarkDetail {...props} />)
    return props
  }

  it('shows the parts in order, with provenance after status and abstract, and remove last', () => {
    renderDetail()
    const at = (el: HTMLElement | null) => {
      if (!el) throw new Error('missing element')
      return el
    }
    const title = at(screen.getByRole('link', { name: b.title }))
    const claimLabel = at(screen.getByText('Bookmarked for:'))
    const status = at(screen.getByRole('group', { name: 'Reading status' }))
    const abstract = at(screen.getByText(b.abstract ?? ''))
    const notes = at(screen.getByText('Notes', { selector: 'h3,h4,span,p,div' }))
    const provenance = at(screen.getByRole('button', { name: 'How this was found' }))
    const remove = at(screen.getByRole('button', { name: 'Remove bookmark' }))
    const order = [title, claimLabel, status, abstract, notes, provenance, remove]
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    expect(title.getAttribute('href')).toBe(b.url)
    expect(screen.getByText(b.claimText)).toBeTruthy()
  })

  it('shows the status with To read as the selected value', () => {
    renderDetail()
    expect(screen.getByRole('button', { name: 'To read' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('calls onRemove from Remove bookmark', () => {
    const { onRemove } = renderDetail()
    fireEvent.click(screen.getByRole('button', { name: 'Remove bookmark' }))
    expect(onRemove).toHaveBeenCalledWith(b.id)
  })

  it('shows the no-abstract line when the bookmark has no abstract', () => {
    renderDetail({ bookmark: { ...b, abstract: null } })
    expect(screen.getByText('No abstract was returned for this record.')).toBeTruthy()
  })
})


// criterion 13: bookmarks view, split and stack
describe('criterion 13: BookmarksView', () => {
  const baseProps = {
    bookmarks: BOOKMARK_LIST,
    selectedId: null as string | null,
    onSelect: vi.fn(),
    onBack: vi.fn(),
    onOpenBookmark: vi.fn(),
    onStatusChange: vi.fn(),
    onAddNote: vi.fn(),
    onDeleteNote: vi.fn(),
    onRemove: vi.fn(),
  }
  const titleLink = () => screen.queryByRole('link', { name: BOOKMARK_FIXTURE.title })

  it('split: shows the list and the detail side by side, with a prompt when nothing is selected', () => {
    render(<BookmarksView {...baseProps} layout="split" />)
    expect(screen.getAllByRole('button', { name: /For:/ })).toHaveLength(2)
    expect(screen.getByText('Select a bookmark to see its details and notes.')).toBeTruthy()
  })

  it('split: selecting a row calls onSelect with its id', () => {
    const onSelect = vi.fn()
    render(<BookmarksView {...baseProps} onSelect={onSelect} layout="split" />)
    fireEvent.click(screen.getByRole('button', { name: /Follow-up cost analysis/ }))
    expect(onSelect).toHaveBeenCalledWith('bm-9')
  })

  it('stack with no selection: the list only', () => {
    render(<BookmarksView {...baseProps} layout="stack" />)
    expect(screen.getAllByRole('button', { name: /For:/ })).toHaveLength(2)
    expect(titleLink()).toBeNull()
    expect(screen.queryByRole('button', { name: '←  Bookmarks' })).toBeNull()
  })

  it('stack with a selection: the detail with a ←  Bookmarks back link at 13 px', () => {
    const onBack = vi.fn()
    render(<BookmarksView {...baseProps} selectedId="bm-1" onBack={onBack} layout="stack" />)
    expect(titleLink()).not.toBeNull()
    // The accessible name collapses the double space; the copy itself is checked on textContent.
    const back = screen.getByRole('button', { name: '← Bookmarks' })
    expect(back.textContent).toBe('←  Bookmarks')
    expect(back.className).toContain('text-[13px]')
    fireEvent.click(back)
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('no bookmarks: says so and how to make one', () => {
    render(<BookmarksView {...baseProps} bookmarks={[]} layout="split" />)
    expect(screen.getByText('No bookmarks yet. Open Find reading on a claim, then bookmark a result.')).toBeTruthy()
  })

  it('filtered to nothing: says so, and Clear filters restores the list', () => {
    render(
      <BookmarksView
        {...baseProps}
        layout="split"
        initialFilters={{ ...NO_FILTERS, evidenceType: 'Observational' }}
      />,
    )
    expect(screen.getByText('No bookmarks match these filters.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getAllByRole('button', { name: /For:/ })).toHaveLength(2)
  })
})


// criterion 14: settings stage row
describe('criterion 14: SettingsStageRow', () => {
  const modelOptions = [
    { value: 'model-a', label: 'Model A' },
    { value: 'model-b', label: 'Model B' },
  ]
  const props = () => ({
    variant: 'desktop' as const,
    number: '01',
    stage: 'Structuring',
    model: 'model-a',
    modelOptions,
    effort: 'low' as const,
    onModelChange: vi.fn(),
    onEffortChange: vi.fn(),
  })

  it('offers Low, Medium and High as the effort options', () => {
    expect(EFFORT_OPTIONS.map((o) => o.label)).toEqual(['Low', 'Medium', 'High'])
  })

  it('uses select fields for model and effort', () => {
    render(<SettingsStageRow {...props()} />)
    expect(screen.getByRole('combobox', { name: 'Model' })).toBeTruthy()
    expect(screen.getByRole('combobox', { name: 'Effort' })).toBeTruthy()
  })

  it('calls onEffortChange at once when effort is picked', () => {
    const p = props()
    render(<SettingsStageRow {...p} />)
    fireEvent.click(screen.getByRole('combobox', { name: 'Effort' }))
    const high = screen.getByRole('option', { name: 'High' })
    fireEvent.pointerDown(high)
    fireEvent.pointerUp(high)
    fireEvent.click(high)
    expect(p.onEffortChange).toHaveBeenCalledWith('high')
  })

  it('has no submit button, no form and no save button', () => {
    const { container } = render(<SettingsStageRow {...props()} />)
    expect(container.querySelector('button[type=submit]')).toBeNull()
    expect(container.querySelector('form')).toBeNull()
    expect(screen.queryByRole('button', { name: /save/i })).toBeNull()
  })
})

// fix round 1: long unbroken text wraps instead of overflowing a phone width
describe('fix round 1: long text breaks', () => {
  it('lets provenance rows and the argument text break long words', () => {
    const p = BOOKMARK_FIXTURE.provenance as ProvenanceRecord
    render(<ProvenanceDisclosure provenance={p} crossReferences={null} onOpenBookmark={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'How this was found' }))
    expect(screen.getByText(p.why).className).toContain('break-words')
    fireEvent.click(screen.getByRole('button', { name: 'Argument text at time of saving' }))
    expect(screen.getByText(p.argumentText).className).toContain('break-words')
  })

  it('lets note text break long words', () => {
    render(<BookmarkNotes notes={[{ id: 'n9', text: 'https://example.org/' + 'z'.repeat(120), savedAt: '2026-11-03T10:00:00Z' }]} onAddNote={vi.fn()} onDeleteNote={vi.fn()} />)
    expect(screen.getByText(/^https:\/\/example\.org\/z+$/).className).toContain('break-words')
  })
})

describe('ProvenanceDisclosure: repeated sub-claim texts', () => {
  it('lists a repeated sub-claim without a duplicate-key error', () => {
    const p = BOOKMARK_FIXTURE.provenance as ProvenanceRecord
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      render(
        <ProvenanceDisclosure
          provenance={{ ...p, subClaims: ['Z', 'Z'] }}
          crossReferences={BOOKMARK_FIXTURE.crossReferences as CrossReference}
          onOpenBookmark={vi.fn()}
        />,
      )
      fireEvent.click(screen.getByRole('button', { name: 'How this was found' }))
      expect(screen.getAllByText('Z')).toHaveLength(2)
      const sameKey = errorSpy.mock.calls.filter((c) => String(c[0]).includes('same key'))
      expect(sameKey).toEqual([])
    } finally {
      errorSpy.mockRestore()
    }
  })
})

describe('ProvenanceDisclosure: no sub-claims sent', () => {
  it('shows None alone, with no empty list', () => {
    const p = BOOKMARK_FIXTURE.provenance as ProvenanceRecord
    render(
      <ProvenanceDisclosure
        provenance={{ ...p, subClaims: [] }}
        crossReferences={BOOKMARK_FIXTURE.crossReferences as CrossReference}
        onOpenBookmark={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'How this was found' }))
    const label = screen.getByText('Sub-claims sent as context')
    const value = label.nextElementSibling as HTMLElement
    expect(value.textContent).toBe('None')
    expect(value.querySelector('ul')).toBeNull()
  })
})


// round 2 interaction states: navigation (pen node 10 / Navigation interaction states)
describe('R2-1 nav links: size, padding, radius, gap and label size', () => {
  it('each destination is a 40px flex row with 9px side padding, 6px radius, 7px gap and a 14px label', () => {
    render(<AppHeader variant="desktop" bookmarkCount={4} current="bookmarks" />)
    for (const name of ['Arguments', 'Bookmarks']) {
      const link = screen.getByRole('link', { name: new RegExp(name) })
      expectTokens(link, [
        'flex',
        'items-center',
        'h-10',
        'px-[9px]',
        'rounded-[6px]',
        'gap-[7px]',
        'text-[14px]',
      ])
      expect(classTokens(link)).not.toContain('text-[13px]')
    }
  })
})

describe('R2-2 nav rest and hover', () => {
  it('rest: medium weight in the muted ink with no fill', () => {
    render(<AppHeader variant="desktop" bookmarkCount={4} current="bookmarks" />)
    const rest = screen.getByRole('link', { name: 'Arguments' })
    expectTokens(rest, ['font-medium', 'text-parchment-muted-ink'])
    expect(classTokens(rest).filter((t) => /^bg-/.test(t))).toEqual([])
  })

  it('hover: the active wash behind and the accent ink', () => {
    render(<AppHeader variant="desktop" bookmarkCount={4} current="bookmarks" />)
    expectTokens(screen.getByRole('link', { name: 'Arguments' }), ['hover:bg-parchment-active-wash', 'hover:text-parchment-accent'])
  })
})

describe('R2-3 current destination', () => {
  it('is bold in the accent ink, with no underline on the link', () => {
    render(<AppHeader variant="desktop" bookmarkCount={4} current="bookmarks" />)
    const current = screen.getByRole('link', { name: /Bookmarks/ })
    expectTokens(current, ['font-bold', 'text-parchment-accent'])
    expect(classTokens(current).filter((t) => /(^|:)underline$/.test(t))).toEqual([])
  })
})

describe('R2-4 keyboard focus ring', () => {
  it('shows a 2px accent ring drawn inside the link on focus-visible, with no outline', () => {
    render(<AppHeader variant="desktop" bookmarkCount={4} current="bookmarks" />)
    expectTokens(screen.getByRole('link', { name: 'Arguments' }), [
      'focus-visible:ring-2',
      'focus-visible:ring-inset',
      'focus-visible:ring-parchment-accent',
      'focus-visible:outline-none',
    ])
  })
})

describe('R2-5 count chip states', () => {
  it('is semibold on the count wash, and the link group hover switches it to the selected wash', () => {
    render(<AppHeader variant="desktop" bookmarkCount={4} current="arguments" />)
    const bookmarks = screen.getByRole('link', { name: /Bookmarks/ })
    expectTokens(bookmarks, ['group'])
    const chip = bookmarks.querySelector('span') as HTMLElement
    expectTokens(chip, ['font-semibold', 'bg-parchment-count-wash', 'group-hover:bg-parchment-selected-wash'])
  })
})
