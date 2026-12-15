import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { AppHeader } from '@/components/design/app-header'
import { phonePreview } from '@/stories/phone-width'

// The header is phone only (issue 116); from md up the sidebar replaces it (see app-sidebar.stories.tsx).
const meta = {
  title: 'Design/AppHeader',
  component: AppHeader,
  args: { variant: 'phone', bookmarkCount: 3, current: 'arguments', onNavigate: fn() },
} satisfies Meta<typeof AppHeader>

export default meta
type Story = StoryObj<typeof meta>

export const Phone: Story = { parameters: phonePreview }
export const PhoneMenuOpen: Story = { args: { defaultMenuOpen: true } }
