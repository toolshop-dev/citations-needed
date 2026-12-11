import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReadingResultCard, type ReadingResult } from '@/components/design/reading-result'

afterEach(() => cleanup())

// Pen (#57 glyphs): external links end with a decorative ↗.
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

describe('pen: external link glyph', () => {
  it('the title link ends with ↗ outside its accessible name', () => {
    render(<ReadingResultCard {...result} onToggleBookmark={vi.fn()} />)
    const link = screen.getByRole('link', { name: 'Ferry emissions study' })
    expect(link.querySelector('[aria-hidden="true"]')?.textContent).toContain('↗')
  })
})
