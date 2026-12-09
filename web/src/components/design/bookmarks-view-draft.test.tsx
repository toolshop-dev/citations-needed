import { afterEach, describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { BookmarksView } from '@/components/design/bookmarks-view'
import { BOOKMARK_FIXTURE, BOOKMARK_SECOND, BOOKMARK_LIST } from '@/test/bookmark-fixture'

afterEach(() => cleanup())

// Stateful harness: selection changes the way it does in the app.
function SplitHarness({ onAddNote }: { onAddNote: (id: string, text: string) => void }) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  return (
    <BookmarksView
      bookmarks={BOOKMARK_LIST}
      layout="split"
      selectedId={selectedId}
      onSelect={setSelectedId}
      onBack={vi.fn()}
      onOpenBookmark={vi.fn()}
      onStatusChange={vi.fn()}
      onAddNote={onAddNote}
      onDeleteNote={vi.fn()}
      onRemove={vi.fn()}
    />
  )
}

// Row buttons are rendered in BOOKMARK_LIST order: first is A, second is B.
const rowButtons = () => screen.getAllByRole('button', { name: /For:/ })

describe('BookmarksView note draft per bookmark', () => {
  it('does not carry a typed note draft from bookmark A over to bookmark B', () => {
    render(<SplitHarness onAddNote={vi.fn()} />)

    fireEvent.click(rowButtons()[0])
    fireEvent.change(screen.getByRole('textbox', { name: 'Note' }), { target: { value: 'draft for A' } })
    expect((screen.getByRole('textbox', { name: 'Note' }) as HTMLInputElement).value).toBe('draft for A')

    fireEvent.click(rowButtons()[1])
    expect((screen.getByRole('textbox', { name: 'Note' }) as HTMLInputElement).value).toBe('')
  })

  it('saves a note added after selecting B to B, not A', () => {
    const onAddNote = vi.fn()
    render(<SplitHarness onAddNote={onAddNote} />)

    fireEvent.click(rowButtons()[0])
    fireEvent.change(screen.getByRole('textbox', { name: 'Note' }), { target: { value: 'draft for A' } })

    fireEvent.click(rowButtons()[1])
    fireEvent.change(screen.getByRole('textbox', { name: 'Note' }), { target: { value: 'note for B' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }))

    expect(onAddNote).toHaveBeenCalledTimes(1)
    expect(onAddNote).toHaveBeenCalledWith(BOOKMARK_SECOND.id, 'note for B')
    expect(onAddNote).not.toHaveBeenCalledWith(BOOKMARK_FIXTURE.id, expect.anything())
  })
})
