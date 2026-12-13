import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { FallbackSearchList } from '@/components/design/fallback-search-list'

afterEach(() => cleanup())

describe('criterion 17: fallback search links', () => {
  it('each query is a new-tab link to a web search for that query', () => {
    render(<FallbackSearchList queries={['ferry emissions cut', 'ferry & electrification']} />)
    const first = screen.getByRole('link', { name: 'ferry emissions cut' })
    expect(first.getAttribute('href')).toBe('https://www.google.com/search?q=ferry%20emissions%20cut')
    expect(first.getAttribute('target')).toBe('_blank')
    expect(first.getAttribute('rel')).toContain('noopener')
    const second = screen.getByRole('link', { name: 'ferry & electrification' })
    expect(second.getAttribute('href')).toBe('https://www.google.com/search?q=ferry%20%26%20electrification')
  })
})

describe('criterion H: fallback list type, arrow and heading', () => {
  it('no extra heading renders above the links', () => {
    render(<FallbackSearchList queries={['ferry emissions cut']} />)
    expect(screen.queryByRole('heading')).toBeNull()
    expect(screen.queryByText('Try these searches by hand')).toBeNull()
  })

  it('each link is 12 px semibold accent and ends with an aria-hidden arrow outside its name', () => {
    render(<FallbackSearchList queries={['ferry emissions cut']} />)
    const link = screen.getByRole('link', { name: 'ferry emissions cut' })
    expect(link.className).toContain('text-[12px]')
    expect(link.className).toContain('font-semibold')
    expect(link.className).toContain('text-parchment-accent')
    const arrow = link.querySelector('[aria-hidden="true"]') as HTMLElement
    expect(arrow.textContent).toContain('↗')
    expect(link.lastElementChild).toBe(arrow)
  })
})
