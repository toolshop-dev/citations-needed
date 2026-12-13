import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { CatalogueHint } from '@/components/design/catalogue-hint'

afterEach(() => cleanup())

const EXACT =
  'Results come from the OpenAlex scholarly index. Check your own access by searching Royal Holloway LibrarySearch ↗ for these terms.'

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

describe('criterion F: catalogue hint type and link', () => {
  it('the paragraph is 12 px', () => {
    const { container } = render(<CatalogueHint libraryHref="https://library.example.org/search" />)
    const paragraph = container.querySelector('p') as HTMLElement
    expect(paragraph.className).toContain('text-[12px]')
    expect(paragraph.className).not.toContain('text-[13px]')
  })

  it('the link is 12 px semibold accent, and ends with an aria-hidden arrow outside its name', () => {
    render(<CatalogueHint libraryHref="https://library.example.org/search" />)
    const link = screen.getByRole('link', { name: 'Royal Holloway LibrarySearch' })
    expect(link.className).toContain('text-[12px]')
    expect(link.className).toContain('font-semibold')
    expect(link.className).toContain('text-parchment-accent')
    const arrow = link.querySelector('[aria-hidden="true"]') as HTMLElement
    expect(arrow.textContent).toContain('↗')
    expect(link.lastElementChild).toBe(arrow)
  })
})
