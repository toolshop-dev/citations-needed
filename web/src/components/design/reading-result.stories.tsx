import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { ReadingResultCard } from '@/components/design/reading-result'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/ReadingResultCard',
  component: ReadingResultCard,
  args: {
    id: 'w1',
    title: 'Ferry electrification and emissions',
    href: 'https://example.org/work',
    kind: 'Journal article',
    authors: ['A. Author', 'B. Writer', 'C. Editor', 'D. Reviewer', 'E. Extra'],
    year: 2021,
    venue: 'Transport Journal',
    citedBy: 12,
    reason: 'Covers the claim directly, with data from the same period.',
    openAccess: true,
    alsoSurfacedFor: ['Ferry routes are cleaner'],
    saved: false,
    onToggleBookmark: fn(),
  },
  argTypes: { saved: { control: 'boolean' }, openAccess: { control: 'boolean' } },
} satisfies Meta<typeof ReadingResultCard>

export default meta
type Story = StoryObj<typeof meta>

export const Saved: Story = { args: { saved: true } }
export const Unsaved: Story = { args: { saved: false } }

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
