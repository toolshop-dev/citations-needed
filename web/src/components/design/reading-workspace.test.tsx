import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ReadingWorkspace } from '@/components/design/reading-pane'

afterEach(() => cleanup())

function Host() {
  const [paneOpen, setPaneOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setPaneOpen(true)}>Open pane</button>
      <button type="button" onClick={() => setPaneOpen(false)}>Close pane</button>
      <ReadingWorkspace
        paneOpen={paneOpen}
        tree={<div data-testid="tree">Claim tree</div>}
        pane={<div data-testid="pane">Pane</div>}
      />
    </>
  )
}

describe('criterion 5: the tree stays mounted', () => {
  it('is the same DOM node before, while and after the pane opens and closes', () => {
    const { rerender } = render(<Host />)
    const before = screen.getByTestId('tree')

    fireEvent.click(screen.getByRole('button', { name: 'Open pane' }))
    expect(screen.getByTestId('pane')).toBeTruthy()
    expect(screen.getByTestId('tree')).toBe(before)

    fireEvent.click(screen.getByRole('button', { name: 'Close pane' }))
    expect(screen.queryByTestId('pane')).toBeNull()
    expect(screen.getByTestId('tree')).toBe(before)
    rerender(<Host />)
    expect(screen.getByTestId('tree')).toBe(before)
  })
})
