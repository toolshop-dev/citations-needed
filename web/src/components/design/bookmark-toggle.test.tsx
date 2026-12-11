import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BookmarkToggle } from '@/components/design/bookmark-toggle'

afterEach(() => cleanup())

// Pen: lucide Bookmark at 18 px, accent; outline when unsaved, filled when saved.
describe('pen: bookmark toggle', () => {
  it('renders lucide Bookmark at 18 px in accent', () => {
    render(<BookmarkToggle saved={false} onSavedChange={vi.fn()} label="Caffeine" />)
    const button = screen.getByRole('button', { name: 'Bookmark: Caffeine' })
    const icon = button.querySelector('svg')!
    expect(icon.getAttribute('class')).toContain('lucide-bookmark')
    expect(icon.getAttribute('class')).toContain('size-[18px]')
    expect(button.className).toContain('text-parchment-accent')
  })

  it('is outline when unsaved and filled when saved', () => {
    const { rerender } = render(<BookmarkToggle saved={false} onSavedChange={vi.fn()} label="Caffeine" />)
    expect(screen.getByRole('button', { name: 'Bookmark: Caffeine' }).querySelector('svg')!.getAttribute('fill')).toBe('none')
    rerender(<BookmarkToggle saved onSavedChange={vi.fn()} label="Caffeine" />)
    expect(screen.getByRole('button', { name: 'Remove bookmark: Caffeine' }).querySelector('svg')!.getAttribute('fill')).toBe('currentColor')
  })

  it('a saved toggle keeps the sheet background, with a filled accent icon (pen)', () => {
    render(<BookmarkToggle saved onSavedChange={vi.fn()} label="Caffeine" />)
    const button = screen.getByRole('button', { name: 'Remove bookmark: Caffeine' })
    expect(button.className).not.toContain('data-[pressed]:bg-parchment-accent')
    expect(button.className).not.toContain('data-[pressed]:text-parchment-sheet')
    expect(button.className).toContain('bg-card')
    // The base Toggle sets bg-muted on aria-pressed and data-[state=on]; the saved toggle must override both.
    expect(button.className).toContain('aria-pressed:bg-card')
    expect(button.className).toContain('data-[state=on]:bg-card')
  })

  it('reports the new state when pressed', () => {
    const onSavedChange = vi.fn()
    render(<BookmarkToggle saved={false} onSavedChange={onSavedChange} label="Caffeine" />)
    fireEvent.click(screen.getByRole('button', { name: 'Bookmark: Caffeine' }))
    expect(onSavedChange.mock.calls[0][0]).toBe(true)
  })
})
