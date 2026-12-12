import type { Meta, StoryObj } from '@storybook/react'
import { phoneWidth, phonePreview } from '@/stories/phone-width'
import { CheckYourEmailScreen } from './check-your-email'

const meta = {
  title: 'Auth/Check your email',
  component: CheckYourEmailScreen,
  args: { state: 'ResetLinkRequested' },
} satisfies Meta<typeof CheckYourEmailScreen>

export default meta
type Story = StoryObj<typeof meta>

// Pen states (citations-needed.pen, page Authentication), one export per state and one Phone export each.
export const ResetLinkRequested: Story = { args: { state: 'ResetLinkRequested' } }
export const ResetLinkRequestedPhone: Story = { args: { state: 'ResetLinkRequested' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
