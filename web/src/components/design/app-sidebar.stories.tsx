import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { AppSidebar } from '@/components/design/app-sidebar'

const meta = {
  title: 'Design/AppSidebar',
  component: AppSidebar,
  args: { bookmarkCount: 3, current: 'arguments', onNavigate: fn(), onSignOut: fn() },
} satisfies Meta<typeof AppSidebar>

export default meta
type Story = StoryObj<typeof meta>

export const Expanded: Story = { args: { defaultCollapsed: false } }
export const Collapsed: Story = { args: { defaultCollapsed: true } }
