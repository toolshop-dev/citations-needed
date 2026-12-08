import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { BookmarkToggle } from '@/components/design/bookmark-toggle'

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
