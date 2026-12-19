import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ArgumentComposer } from '@/components/design/argument-composer'

afterEach(() => cleanup())

// Pen (#57): the placeholder is "Write your argument…". The strapline is no longer the composer's helper: it is the
// shared masthead's context line on the page (issue 157), so the composer renders no helper of its own.
describe('pen: argument composer copy', () => {
  it('the placeholder is "Write your argument…" and "Ramble if you like" is gone', () => {
    render(<ArgumentComposer onSubmit={vi.fn()} />)
    expect(screen.getByPlaceholderText('Write your argument…')).toBeTruthy()
    expect(screen.queryByText(/Ramble if you like/)).toBeNull()
  })

  it('renders no strapline under the input: it belongs to the masthead', () => {
    render(<ArgumentComposer onSubmit={vi.fn()} />)
    expect(screen.queryByText('Paste or describe an argument. Rough is fine.')).toBeNull()
  })

  it('the textarea is named "Your argument", and described by the page strapline passed in as describedBy', () => {
    render(
      <>
        <p id="strapline-1">Paste or describe an argument. Rough is fine.</p>
        <ArgumentComposer onSubmit={vi.fn()} describedBy="strapline-1" />
      </>,
    )
    const textarea = screen.getByRole('textbox', { name: 'Your argument' })
    expect(textarea.getAttribute('aria-describedby')).toBe('strapline-1')
  })

  it('the textarea is also described by the error message while it shows', () => {
    render(
      <>
        <p id="strapline-2">Paste or describe an argument. Rough is fine.</p>
        <ArgumentComposer onSubmit={vi.fn()} describedBy="strapline-2" />
      </>,
    )
    const textarea = screen.getByRole('textbox', { name: 'Your argument' })
    fireEvent.keyDown(textarea, { key: 'Enter' })
    const ids = (textarea.getAttribute('aria-describedby') ?? '').split(' ')
    expect(ids).toHaveLength(2)
    expect(ids[0]).toBe('strapline-2')
    expect(screen.getByRole('alert').id).toBe(ids[1])
  })
})

// Pen New Argument · draft · Desktop (SyiN1, aipkD): "Keyboard help" is 12px, muted ink, under the input.
// The phone draft (CpZEn) has no keyboard help, so it is hidden below the sm breakpoint.
describe('pen: argument composer keyboard help', () => {
  it('shows "Enter to send · Shift+Enter for a new line" under the input, 12px muted ink, desktop only', () => {
    const { container } = render(<ArgumentComposer onSubmit={vi.fn()} />)
    const hint = screen.getByText('Enter to send · Shift+Enter for a new line')
    const box = container.querySelector('[data-slot="argument-composer"]')!
    expect(box.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(hint.className).toContain('text-xs')
    expect(hint.className).toContain('text-parchment-muted-ink')
    expect(hint.className).toContain('hidden')
    expect(hint.className).toContain('sm:block')
  })
})
