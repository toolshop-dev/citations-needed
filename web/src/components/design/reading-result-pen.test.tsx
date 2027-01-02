import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReadingResultCard, type ReadingResult } from '@/components/design/reading-result'

afterEach(() => cleanup())

const result: ReadingResult = {
  id: 'w1',
  title: 'Ferry emissions study',
  href: 'https://example.org/W1',
  kind: 'article',
  authors: ['A. Rivera'],
  year: 2024,
  reason: 'reports the effect',
  openAccess: true,
  alsoSurfacedFor: [],
  saved: false,
} as ReadingResult

describe('pen: work titles carry no arrow', () => {
  it('the title link has no ↗, so its accessible name and text are the title alone', () => {
    render(<ReadingResultCard {...result} onToggleBookmark={vi.fn()} />)
    const link = screen.getByRole('link', { name: 'Ferry emissions study' })
    expect(link.textContent).toBe('Ferry emissions study')
    expect(link.querySelector('[aria-hidden="true"]')).toBeNull()
  })
})

describe('pen: result card spacing', () => {
  it('pads the card 16 px, with a 10 px gap and a 6 px radius', () => {
    const { container } = render(<ReadingResultCard {...result} onToggleBookmark={vi.fn()} />)
    const card = container.querySelector('article') as HTMLElement
    expect(card.className).toContain('p-4')
    expect(card.className).toContain('gap-2.5')
    expect(card.className).toContain('rounded-[6px]')
    expect(card.className).not.toContain('p-3')
    expect(card.className).not.toContain('gap-1.5')
  })
})
