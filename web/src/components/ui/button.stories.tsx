import type { Meta, StoryObj } from '@storybook/react'
import { ArrowUp } from 'lucide-react'
import { Button } from '@/components/ui/button'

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
