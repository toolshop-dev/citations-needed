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
    fireEvent.click(close)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
