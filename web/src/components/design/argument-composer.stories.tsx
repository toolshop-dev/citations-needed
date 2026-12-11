import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { ArgumentComposer } from '@/components/design/argument-composer'
import { phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/ArgumentComposer',
  component: ArgumentComposer,
  args: { onSubmit: fn() },
} satisfies Meta<typeof ArgumentComposer>

export default meta
type Story = StoryObj<typeof meta>

// Typing in the composer changes its state, so the story starts from the empty state.
export const Default: Story = {}
export const Empty: Story = {}
// Phone width: the composer at 390 px, the width of the phone layout.
export const Phone: Story = {
  parameters: phonePreview,
  decorators: [
    (Story) => (
      <div style={{ width: 390 }}>
        <Story />
      </div>
    ),
  ],
}
