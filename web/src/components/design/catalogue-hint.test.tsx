import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { CatalogueHint } from '@/components/design/catalogue-hint'

afterEach(() => cleanup())

const EXACT =
  'Results come from the OpenAlex scholarly index. Check your own access by searching Royal Holloway LibrarySearch for these terms.'

describe('criterion 10: catalogue hint', () => {
  it('has the exact sentence, with the library name as a link to libraryHref', () => {
    const { container } = render(<CatalogueHint libraryHref="https://library.example.org/search" />)
    expect(container.textContent).toBe(EXACT)
    const link = screen.getByRole('link', { name: 'Royal Holloway LibrarySearch' })
    expect(link.getAttribute('href')).toBe('https://library.example.org/search')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toContain('noopener')
  })
})
