import type { Meta, StoryObj } from '@storybook/react'
import { phoneWidth, phonePreview } from '@/stories/phone-width'
import { SignedOutScreen } from './signed-out'

const meta = {
  title: 'Auth/Signed out',
  component: SignedOutScreen,
  args: { state: 'AfterSignOut' },
} satisfies Meta<typeof SignedOutScreen>

export default meta
type Story = StoryObj<typeof meta>

// Pen states (citations-needed.pen, page Authentication), one export per state and one Phone export each.
export const AfterSignOut: Story = { args: { state: 'AfterSignOut' } }
export const AfterSignOutPhone: Story = { args: { state: 'AfterSignOut' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const SessionExpired: Story = { args: { state: 'SessionExpired' } }
export const SessionExpiredPhone: Story = { args: { state: 'SessionExpired' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
