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
// Phone width: the dialog presentation, whose close control is "← Back to claims", at 390 px.
export const Phone: Story = {
  args: { presentation: 'dialog' },
  decorators: [
    (Story) => (
      <div style={{ width: 390 }}>
        <Story />
      </div>
    ),
  ],
}
