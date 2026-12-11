import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReadingToolbar } from '@/components/design/reading-toolbar'

afterEach(() => cleanup())

describe('criterion 11: toolbar actions', () => {
  it('"Search again" is a button that calls onSearchAgain', () => {
    const onSearchAgain = vi.fn()
    render(<ReadingToolbar onSearchAgain={onSearchAgain} onSearchAgainWithoutCache={vi.fn()} onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Search again' }))
    expect(onSearchAgain).toHaveBeenCalledTimes(1)
  })

  it('"× Close" is a text control that calls onClose', () => {
    const onClose = vi.fn()
    render(<ReadingToolbar onSearchAgain={vi.fn()} onSearchAgainWithoutCache={vi.fn()} onClose={onClose} />)
    const close = screen.getByRole('button', { name: '× Close' })
    expect(close.textContent).toBe('× Close')
    expect(close.className).toContain('text-[13px]')
    expect(close.className).toContain('font-semibold')
    expect(close.className).toContain('text-parchment-accent')
    expect(close.querySelector('svg')).toBeNull()
    fireEvent.click(close)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
