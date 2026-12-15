import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReadingToolbar } from '@/components/design/reading-toolbar'

afterEach(() => cleanup())

describe('criterion 11: toolbar actions', () => {
  it('the close control is a 44 px icon button named Close reading, with a 20 px icon, and calls onClose', () => {
    const onClose = vi.fn()
    render(<ReadingToolbar onClose={onClose} />)
    const close = screen.getByRole('button', { name: 'Close reading' })
    expect(close.textContent).toBe('')
    expect(close.className).toContain('size-11')
    expect(close.querySelector('svg')?.getAttribute('class')).toContain('size-5')
    // Pen (Close reading button, b2Ku3): a sheet fill, a 1 px rule border, a 6 px radius, and ink (the icon inherits it).
    const tokens = (close.getAttribute('class') ?? '').split(/\s+/)
    expect(tokens).toEqual(expect.arrayContaining(['bg-parchment-sheet', 'border', 'border-parchment-rule', 'rounded-md', 'text-parchment-ink']))
    fireEvent.click(close)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
