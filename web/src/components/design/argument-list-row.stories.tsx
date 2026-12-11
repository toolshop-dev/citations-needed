import type { Meta, StoryObj } from '@storybook/react'
import { ArgumentListRow } from '@/components/design/argument-list-row'
import { phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/ArgumentListRow',
  component: ArgumentListRow,
  args: {
    title: 'Cities should build more housing',
    claimCount: 9,
    flaggedCount: 3,
    bookmarkCount: 2,
    lastChanged: '8 Dec 2026',
    variant: 'desktop',
  },
  argTypes: {
    variant: { control: 'inline-radio', options: ['desktop', 'phone'] },
    claimCount: { control: 'number' },
    flaggedCount: { control: 'number' },
    bookmarkCount: { control: 'number' },
  },
} satisfies Meta<typeof ArgumentListRow>

export default meta
type Story = StoryObj<typeof meta>

export const Desktop: Story = {}
export const Phone: Story = { args: { variant: 'phone' }, parameters: phonePreview }
