import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { ArgumentComposer } from '@/components/design/argument-composer'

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
