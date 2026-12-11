import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { ReadingPane } from '@/components/design/reading-pane'
import type { ReadingResult } from '@/components/design/reading-result'
import { phonePreview } from '@/stories/phone-width'

const result = (id: string, title: string, overrides: Partial<ReadingResult> = {}): ReadingResult => ({
  id,
  title,
  href: 'https://example.org/work',
  kind: 'Journal article',
  authors: ['A. Author', 'B. Writer'],
  year: 2021,
  venue: 'Transport Journal',
  citedBy: 12,
  reason: 'Covers the claim directly, with data from the same period.',
  openAccess: true,
  alsoSurfacedFor: [],
  saved: false,
  ...overrides,
})

const twoResults = [
  result('w1', 'Ferry electrification and emissions'),
  result('w2', 'Coastal transport and carbon', { openAccess: false, alsoSurfacedFor: ['Ferry routes are cleaner'] }),
]

const meta = {
  title: 'Design/ReadingPane',
  component: ReadingPane,
  args: {
    claimText: 'Ferries cut emissions on short routes',
    evidence: 'Peer-reviewed study',
    recency: 'Published 2021 or later',
    presentation: 'inline',
    open: true,
    onClose: fn(),
    onSearchAgain: fn(),
    onSearchAgainWithoutCache: fn(),
    libraryHref: 'https://example.org/library-search',
    state: { kind: 'ready' },
    results: twoResults,
    fallbackQueries: ['ferry emissions short routes', 'ferry electrification study'],
    onToggleBookmark: fn(),
    stages: {
      plan: { cached: true, calledAt: '2026-12-08T10:00:00.000Z' },
      select: { cached: false, calledAt: '2026-12-09T09:30:00.000Z' },
    },
  },
  argTypes: {
    presentation: { control: 'radio', options: ['inline', 'dialog'] },
    open: { control: 'boolean' },
  },
} satisfies Meta<typeof ReadingPane>

export default meta
type Story = StoryObj<typeof meta>

export const Searching: Story = {
  args: { state: { kind: 'searching', step: 'Searching OpenAlex…' }, results: [] },
}
export const Results: Story = {
  args: { results: [...twoResults, result('w3', 'Ferry fleets and fuel use'), result('w4', 'Short sea crossings')] },
}
export const FewMatches: Story = {
  args: { results: [twoResults[0]] },
}
export const NoMatches: Story = {
  args: { results: [] },
}
export const NoRecords: Story = {
  args: { results: [], noRecords: true },
}
export const Error: Story = {
  args: {
    state: {
      kind: 'error',
      message: 'Could not find reading: the catalogue did not respond. Try again.',
      onRetry: fn(),
    },
    results: [],
  },
}
export const Phone: Story = {
  parameters: phonePreview,
  args: { presentation: 'dialog' },
}
