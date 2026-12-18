import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { Files } from 'lucide-react'
import { ArgumentsEmptyState } from '@/components/design/arguments-empty-state'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/ArgumentsEmptyState',
  component: ArgumentsEmptyState,
  args: {
    icon: Files,
    title: 'Nothing to revisit yet',
    guidance: 'Submit your first argument above, and it’ll appear here.',
    action: { label: 'Start an argument', onClick: fn() },
    titleSize: 'home',
  },
  argTypes: { titleSize: { control: 'select', options: ['home', 'list'] } },
} satisfies Meta<typeof ArgumentsEmptyState>

export default meta
type Story = StoryObj<typeof meta>

export const Home: Story = { args: { titleSize: 'home' } }

export const List: Story = {
  args: {
    title: 'No arguments yet',
    guidance: 'Start with a claim or a rough draft. Your arguments will appear here after you submit them.',
    action: { label: 'Start an argument', href: '#/arguments' },
    titleSize: 'list',
  },
}

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
