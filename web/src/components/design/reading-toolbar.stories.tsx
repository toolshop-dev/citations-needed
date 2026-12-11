import { fn, userEvent } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { ReadingToolbar } from '@/components/design/reading-toolbar'
import { phonePreview } from '@/stories/phone-width'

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
  parameters: phonePreview,
  args: { presentation: 'dialog' },
  decorators: [
    (Story) => (
      <div style={{ width: 390 }}>
        <Story />
      </div>
    ),
  ],
}

// Interaction states: each play function puts the first button in the state, then leaves it for the canvas.
export const Hover: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.hover(canvasElement.querySelector('button') as HTMLElement)
  },
}
export const FocusVisible: Story = {
  play: async () => {
    await userEvent.tab()
  },
}
export const Pressed: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.pointer({ keys: '[MouseLeft>]', target: canvasElement.querySelector('button') as HTMLElement })
  },
}
