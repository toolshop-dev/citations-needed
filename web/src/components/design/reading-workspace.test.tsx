import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ReadingWorkspace } from '@/components/design/reading-pane'

afterEach(() => cleanup())

function Host({ presentation = 'inline' }: { presentation?: 'inline' | 'dialog' }) {
  const [paneOpen, setPaneOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setPaneOpen(true)}>Open pane</button>
      <button type="button" onClick={() => setPaneOpen(false)}>Close pane</button>
      <ReadingWorkspace
        paneOpen={paneOpen}
        presentation={presentation}
        source={<div>Source</div>}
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
    // The pane slides out first: it is removed when the slide ends (transitionend).
    expect(screen.getByTestId('pane')).toBeTruthy()
    fireEvent.transitionEnd(document.querySelector('[data-slot="pane-slot"]') as HTMLElement)
    expect(screen.queryByTestId('pane')).toBeNull()
    expect(screen.getByTestId('tree')).toBe(before)
    rerender(<Host />)
    expect(screen.getByTestId('tree')).toBe(before)
  })
})

describe('phone presentation: no side column', () => {
  it('reserves no column for a dialog pane, and the tree keeps its slot', () => {
    render(<Host presentation="dialog" />)
    const tree = screen.getByTestId('tree')
    const row = tree.parentElement!.parentElement!
    expect(row.querySelector('.border-parchment-rule')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Open pane' }))
    expect(row.querySelector('.border-parchment-rule')).toBeNull()
    expect(screen.getByTestId('tree')).toBe(tree)

    fireEvent.click(screen.getByRole('button', { name: 'Close pane' }))
    expect(row.querySelector('.border-parchment-rule')).toBeNull()
    expect(screen.getByTestId('tree')).toBe(tree)
  })
})

describe('criterion 10: desktop pane width', () => {
  it('reserves 476 px for the inline pane, with no percentage cap', () => {
    render(<ReadingWorkspace source={<div>source</div>} tree={<div>tree</div>} pane={<div>pane</div>} paneOpen presentation="inline" />)
    const column = screen.getByText('pane').parentElement as HTMLElement
    expect(column.className).toContain('w-[476px]')
    expect(column.className).not.toContain('max-w-[45%]')
  })
})
