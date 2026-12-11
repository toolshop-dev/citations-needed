import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { BookmarkFilters, NO_FILTERS } from '@/components/design/bookmark-filters'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/BookmarkFilters',
  component: BookmarkFilters,
  args: {
    value: NO_FILTERS,
    options: {
      arguments: ['Policy reform', 'Transit fares'],
      claims: ['Pilot schemes reduced costs', 'Fares fell after the change'],
      evidenceTypes: ['Trial', 'Review', 'Observational'],
    },
    onChange: fn(),
    onClear: fn(),
  },
} satisfies Meta<typeof BookmarkFilters>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Filtered: Story = {
  args: { value: { argument: 'Policy reform', claim: 'all', evidenceType: 'Trial', savedDate: '30' } },
}

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
