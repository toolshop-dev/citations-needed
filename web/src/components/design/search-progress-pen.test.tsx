import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { SearchProgress } from '@/components/design/search-progress'

afterEach(() => cleanup())

// Pen (Reading · Choosing matches): the status, then the explanation, then the three steps.
describe('pen: searching panel order', () => {
  it('shows the status, then the explanation, then the stage list', () => {
    render(<SearchProgress stage="searching" />)
    const status = screen.getByText('Searching OpenAlex…')
    const explanation = screen.getByText('Looking for relevant works in the scholarly index.')
    const stages = screen.getByRole('list')
    expect(status.compareDocumentPosition(explanation) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(explanation.compareDocumentPosition(stages) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

// Pen: a completed stage has an accent tick and progress ink; the current stage is bold accent.
describe('pen: completed and current stages', () => {
  it('a completed stage has an accent tick and progress ink, not bold', () => {
    render(<SearchProgress stage="selection" />)
    const done = screen.getByText('Plan searches').closest('li') as HTMLElement
    expect(done.querySelector('svg')?.getAttribute('class')).toContain('text-parchment-accent')
    expect(done.className).toContain('text-parchment-progress-ink')
    expect(done.className).not.toContain('font-bold')
  })

  it('the current stage is bold accent, with an accent icon', () => {
    render(<SearchProgress stage="selection" />)
    const current = screen.getByText('Choose matches').closest('li') as HTMLElement
    expect(current.className).toContain('font-bold')
    expect(current.className).toContain('text-parchment-accent')
    expect(current.querySelector('svg')?.getAttribute('class')).toContain('text-parchment-accent')
  })
})
