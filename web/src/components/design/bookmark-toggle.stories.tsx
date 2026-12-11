import { fn, userEvent } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { BookmarkToggle } from '@/components/design/bookmark-toggle'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/BookmarkToggle',
  component: BookmarkToggle,
  args: { saved: false, label: 'Structure argument', onSavedChange: fn() },
  argTypes: { saved: { control: 'boolean' }, label: { control: 'text' } },
} satisfies Meta<typeof BookmarkToggle>

export default meta
type Story = StoryObj<typeof meta>

export const Saved: Story = { args: { saved: true } }
export const Unsaved: Story = { args: { saved: false } }

// Interaction states: each play function puts the toggle in the state, then leaves it there for the canvas.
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
export const Disabled: Story = { args: { disabled: true } }

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
