import type { Meta, StoryObj } from '@storybook/react'
import { phoneWidth, phonePreview } from '@/stories/phone-width'
import { ServiceUnavailableScreen } from './service-unavailable'

const meta = {
  title: 'Auth/Service unavailable',
  component: ServiceUnavailableScreen,
  // The pen draws the Try again control, so the story passes a handler; the live app passes the recheck.
  args: { state: 'SignInServiceUnreachable', onRetry: () => {} },
} satisfies Meta<typeof ServiceUnavailableScreen>

export default meta
type Story = StoryObj<typeof meta>

// Pen states (citations-needed.pen, page Authentication), one export per state and one Phone export each.
export const SignInServiceUnreachable: Story = { args: { state: 'SignInServiceUnreachable' } }
export const SignInServiceUnreachablePhone: Story = { args: { state: 'SignInServiceUnreachable' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
