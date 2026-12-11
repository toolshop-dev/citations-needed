import { fn, userEvent } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { BookmarkNotes } from '@/components/design/bookmark-notes'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/BookmarkNotes',
  component: BookmarkNotes,
  args: {
    notes: [
      { id: 'n1', text: 'Check whether the 2019 sample includes the pilot sites.', savedAt: '2026-11-03T09:12:00Z' },
      { id: 'n2', text: 'Cited by the policy brief; use for the second claim.', savedAt: '2026-12-01T16:40:00Z' },
    ],
    onAddNote: fn(),
    onDeleteNote: fn(),
  },
} satisfies Meta<typeof BookmarkNotes>

export default meta
type Story = StoryObj<typeof meta>

export const WithNotes: Story = {}
export const Empty: Story = { args: { notes: [] } }

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }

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
