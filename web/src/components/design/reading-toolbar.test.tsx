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

  it('"Close reading" calls onClose', () => {
    const onClose = vi.fn()
    render(<ReadingToolbar onSearchAgain={vi.fn()} onSearchAgainWithoutCache={vi.fn()} onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Close reading' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
