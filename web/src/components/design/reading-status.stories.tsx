import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { READING_STATUSES, ReadingStatusControl } from '@/components/design/reading-status'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/ReadingStatusControl',
  component: ReadingStatusControl,
  args: { value: 'To read', onValueChange: fn() },
  argTypes: { value: { control: 'select', options: READING_STATUSES } },
} satisfies Meta<typeof ReadingStatusControl>

export default meta
type Story = StoryObj<typeof meta>

export const ToRead: Story = { args: { value: 'To read' } }
export const Read: Story = { args: { value: 'Read' } }
export const Used: Story = { args: { value: 'Used' } }
export const Rejected: Story = { args: { value: 'Rejected' } }

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
