import type { Meta, StoryObj } from '@storybook/react'
import { userEvent } from 'storybook/test'
import { ArrowUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'UI/Button',
  component: Button,
  args: {
    children: 'New argument',
    variant: 'default',
    size: 'default',
    disabled: false,
  },
  argTypes: {
    variant: { control: 'select', options: ['default', 'outline', 'ghost', 'destructive-ghost'] },
    size: { control: 'select', options: ['default', 'submit'] },
  },
} satisfies Meta<typeof Button>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Outline: Story = { args: { variant: 'outline', children: 'Try again' } }
export const Ghost: Story = { args: { variant: 'ghost', children: 'Search again' } }
export const DestructiveGhost: Story = { args: { variant: 'destructive-ghost', children: 'Remove bookmark' } }
export const Submit: Story = {
  args: { size: 'submit', 'aria-label': 'Structure argument', children: <ArrowUp /> },
}
export const Disabled: Story = { args: { disabled: true } }
// Interaction states: each play function puts the button in the state, then leaves it there for the canvas.
export const Hover: Story = {
  args: { children: 'Find reading →' },
  play: async ({ canvasElement }) => {
    await userEvent.hover(canvasElement.querySelector('button') as HTMLElement)
  },
}
export const FocusVisible: Story = {
  args: { children: 'Find reading →' },
  play: async () => {
    await userEvent.tab()
  },
}
export const Pressed: Story = {
  args: { children: 'Find reading →' },
  play: async ({ canvasElement }) => {
    await userEvent.pointer({ keys: '[MouseLeft>]', target: canvasElement.querySelector('button') as HTMLElement })
  },
}

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
