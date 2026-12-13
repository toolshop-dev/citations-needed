import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { AccountMenu } from '@/components/design/account-menu'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/AccountMenu',
  component: AccountMenu,
  args: { onNavigate: fn(), onSignOut: fn() },
} satisfies Meta<typeof AccountMenu>

export default meta
type Story = StoryObj<typeof meta>

export const Closed: Story = { args: { previewState: 'closed' } }
export const Open: Story = { args: { previewState: 'open', defaultOpen: true } }
export const FocusVisible: Story = { args: { previewState: 'focus-visible' } }

export const ClosedPhone: Story = { args: { previewState: 'closed' }, decorators: [phoneWidth], parameters: phonePreview }
export const OpenPhone: Story = { args: { previewState: 'open', defaultOpen: true }, decorators: [phoneWidth], parameters: phonePreview }
export const FocusVisiblePhone: Story = { args: { previewState: 'focus-visible' }, decorators: [phoneWidth], parameters: phonePreview }
