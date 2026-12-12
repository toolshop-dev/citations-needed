import type { Meta, StoryObj } from '@storybook/react'
import { phoneWidth, phonePreview } from '@/stories/phone-width'
import { AccountNotAvailableScreen } from './account-not-available'

const meta = {
  title: 'Auth/Account not available',
  component: AccountNotAvailableScreen,
  args: { state: 'AccountNotPermitted' },
} satisfies Meta<typeof AccountNotAvailableScreen>

export default meta
type Story = StoryObj<typeof meta>

// Pen states (citations-needed.pen, page Authentication), one export per state and one Phone export each.
export const AccountNotPermitted: Story = { args: { state: 'AccountNotPermitted' } }
export const AccountNotPermittedPhone: Story = { args: { state: 'AccountNotPermitted' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
