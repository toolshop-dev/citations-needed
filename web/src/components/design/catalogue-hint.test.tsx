import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { CatalogueHint } from '@/components/design/catalogue-hint'

afterEach(() => cleanup())

// The pen's copy (Catalogue and library hint): the sentence, then the library link on its own line.
const SENTENCE = 'Results come from the OpenAlex scholarly index. To check access, search for the work or terms in:'

describe('criterion 10: catalogue hint', () => {
  it('has the pen sentence, with the library name as a link to libraryHref', () => {
    const { container } = render(<CatalogueHint libraryHref="https://library.example.org/search" />)
    expect(container.querySelector('p')?.textContent).toBe(SENTENCE)
    const link = screen.getByRole('link', { name: 'Royal Holloway LibrarySearch' })
    expect(link.getAttribute('href')).toBe('https://library.example.org/search')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toContain('noopener')
  })

  it('puts the library link on its own line, below the sentence', () => {
    const { container } = render(<CatalogueHint libraryHref="https://library.example.org/search" />)
    const wrapper = container.firstElementChild as HTMLElement
    expect(wrapper.className).toContain('flex-col')
    expect(wrapper.className).toContain('gap-0.5')
    const [paragraph, link] = Array.from(wrapper.children)
    expect(paragraph.tagName).toBe('P')
    expect(link.tagName).toBe('A')
    expect(link.textContent).toContain('Royal Holloway LibrarySearch')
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
