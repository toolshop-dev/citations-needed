import type { Meta, StoryObj } from '@storybook/react'
import { FallbackSearchList } from '@/components/design/fallback-search-list'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/FallbackSearchList',
  component: FallbackSearchList,
  args: { queries: ['ferry emissions short routes', 'ferry electrification study'] },
} satisfies Meta<typeof FallbackSearchList>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
