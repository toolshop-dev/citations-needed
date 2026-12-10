import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { ReadingToolbar } from '@/components/design/reading-toolbar'

const meta = {
  title: 'Design/ReadingToolbar',
  component: ReadingToolbar,
  args: { onSearchAgain: fn(), onSearchAgainWithoutCache: fn(), onClose: fn() },
} satisfies Meta<typeof ReadingToolbar>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
