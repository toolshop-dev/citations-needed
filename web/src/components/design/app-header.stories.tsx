import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { AppHeader } from '@/components/design/app-header'
import { phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/AppHeader',
  component: AppHeader,
  args: { variant: 'desktop', bookmarkCount: 3, current: 'arguments', onNavigate: fn() },
  argTypes: { variant: { control: 'inline-radio', options: ['desktop', 'phone'] } },
} satisfies Meta<typeof AppHeader>

export default meta
type Story = StoryObj<typeof meta>

export const Desktop: Story = {}
export const Phone: Story = { args: { variant: 'phone' }, parameters: phonePreview }
export const PhoneMenuOpen: Story = { args: { variant: 'phone', defaultMenuOpen: true } }
