import type { Meta, StoryObj } from '@storybook/react'
import { phoneWidth, phonePreview } from '@/stories/phone-width'
import { EmailVerificationCodeScreen } from './email-verification-code'

const meta = {
  title: 'Auth/Email verification code',
  component: EmailVerificationCodeScreen,
  args: { state: 'Empty' },
} satisfies Meta<typeof EmailVerificationCodeScreen>

export default meta
type Story = StoryObj<typeof meta>

// Pen states (citations-needed.pen, page Authentication), one export per state and one Phone export each.
export const Empty: Story = { args: { state: 'Empty' } }
export const EmptyPhone: Story = { args: { state: 'Empty' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const CodeFocused: Story = { args: { state: 'CodeFocused' } }
export const CodeFocusedPhone: Story = { args: { state: 'CodeFocused' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const Ready: Story = { args: { state: 'Ready' } }
export const ReadyPhone: Story = { args: { state: 'Ready' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const WrongCode: Story = { args: { state: 'WrongCode' } }
export const WrongCodePhone: Story = { args: { state: 'WrongCode' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const ExpiredCode: Story = { args: { state: 'ExpiredCode' } }
export const ExpiredCodePhone: Story = { args: { state: 'ExpiredCode' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const ResendTooSoon: Story = { args: { state: 'ResendTooSoon' } }
export const ResendTooSoonPhone: Story = { args: { state: 'ResendTooSoon' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const ResendSent: Story = { args: { state: 'ResendSent' } }
export const ResendSentPhone: Story = { args: { state: 'ResendSent' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const Submitting: Story = { args: { state: 'Submitting' } }
export const SubmittingPhone: Story = { args: { state: 'Submitting' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const Resending: Story = { args: { state: 'Resending' } }
export const ResendingPhone: Story = { args: { state: 'Resending' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const NetworkOrServiceError: Story = { args: { state: 'NetworkOrServiceError' } }
export const NetworkOrServiceErrorPhone: Story = { args: { state: 'NetworkOrServiceError' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }

// Not in the pen yet (#74): a failed resend. Exported with a Phone variant like the pen states, but the pen-states
// comparison leaves it out (see auth-stories.test.tsx, NOT_IN_PEN).
export const ResendFailed: Story = { args: { state: 'ResendFailed' } }
export const ResendFailedPhone: Story = { args: { state: 'ResendFailed' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
