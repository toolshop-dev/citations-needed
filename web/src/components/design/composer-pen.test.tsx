import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ArgumentComposer } from '@/components/design/argument-composer'

afterEach(() => cleanup())

// Pen (#57): the placeholder is "Write your argument…", and the helper sits under the input.
describe('pen: argument composer copy', () => {
  it('the placeholder is "Write your argument…" and "Ramble if you like" is gone', () => {
    render(<ArgumentComposer onSubmit={vi.fn()} />)
    expect(screen.getByPlaceholderText('Write your argument…')).toBeTruthy()
    expect(screen.queryByText(/Ramble if you like/)).toBeNull()
  })

  it('the helper "Paste or describe an argument. Rough is fine." sits under the input', () => {
    const { container } = render(<ArgumentComposer onSubmit={vi.fn()} />)
    const helper = screen.getByText('Paste or describe an argument. Rough is fine.')
    const box = container.querySelector('[data-slot="argument-composer"]')!
    expect(box.contains(helper)).toBe(false)
    expect(box.compareDocumentPosition(helper) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(helper.className).toContain('text-[13px]')
    expect(helper.className).toContain('text-parchment-muted-ink')
  })

  it('the textarea is described by the helper, so screen readers hear it', () => {
    render(<ArgumentComposer onSubmit={vi.fn()} />)
    const textarea = screen.getByPlaceholderText('Write your argument…')
    const helper = screen.getByText('Paste or describe an argument. Rough is fine.')
    expect(helper.id).not.toBe('')
    expect(textarea.getAttribute('aria-describedby')?.split(' ')).toContain(helper.id)
  })
})

// Pen New Argument · draft · Desktop (SyiN1, aipkD): "Keyboard help" is 12px, muted ink, after the helper.
// The phone draft (CpZEn) has no keyboard help, so it is hidden below the sm breakpoint.
describe('pen: argument composer keyboard help', () => {
  it('shows "Enter to send · Shift+Enter for a new line" after the helper, 12px muted ink, desktop only', () => {
    render(<ArgumentComposer onSubmit={vi.fn()} />)
    const hint = screen.getByText('Enter to send · Shift+Enter for a new line')
    const helper = screen.getByText('Paste or describe an argument. Rough is fine.')
    expect(helper.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(hint.className).toContain('text-xs')
    expect(hint.className).toContain('text-parchment-muted-ink')
    expect(hint.className).toContain('hidden')
    expect(hint.className).toContain('sm:block')
  })
})
