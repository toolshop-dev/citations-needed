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
