import type { Meta, StoryObj } from '@storybook/react'
import { SEARCH_STAGES, SearchProgress } from '@/components/design/search-progress'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/SearchProgress',
  component: SearchProgress,
  args: { stage: 'planning' },
  argTypes: { stage: { control: 'select', options: SEARCH_STAGES } },
} satisfies Meta<typeof SearchProgress>

export default meta
type Story = StoryObj<typeof meta>

export const Planning: Story = { args: { stage: 'planning' } }
export const Searching: Story = { args: { stage: 'searching' } }
export const Selection: Story = { args: { stage: 'selection' } }

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
