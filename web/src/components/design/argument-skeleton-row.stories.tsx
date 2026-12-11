import type { Meta, StoryObj } from '@storybook/react'
import { ArgumentSkeletonRow } from '@/components/design/argument-skeleton-row'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/ArgumentSkeletonRow',
  component: ArgumentSkeletonRow,
  args: { className: 'max-w-md' },
} satisfies Meta<typeof ArgumentSkeletonRow>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = { args: { className: 'max-w-md' } }

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
