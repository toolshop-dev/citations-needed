import type { Meta, StoryObj } from '@storybook/react'
import { phoneWidth, phonePreview } from '@/stories/phone-width'
import { SetNewPasswordScreen } from './set-new-password'

const meta = {
  title: 'Auth/Set a new password',
  component: SetNewPasswordScreen,
  args: { state: 'Empty' },
} satisfies Meta<typeof SetNewPasswordScreen>

export default meta
type Story = StoryObj<typeof meta>

// Pen states (citations-needed.pen, page Authentication), one export per state and one Phone export each.
export const Empty: Story = { args: { state: 'Empty' } }
export const EmptyPhone: Story = { args: { state: 'Empty' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const PasswordUnder10Characters: Story = { args: { state: 'PasswordUnder10Characters' } }
export const PasswordUnder10CharactersPhone: Story = { args: { state: 'PasswordUnder10Characters' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const TooWeak: Story = { args: { state: 'TooWeak' } }
export const TooWeakPhone: Story = { args: { state: 'TooWeak' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const Weak: Story = { args: { state: 'Weak' } }
export const WeakPhone: Story = { args: { state: 'Weak' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const Fair: Story = { args: { state: 'Fair' } }
export const FairPhone: Story = { args: { state: 'Fair' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const Strong: Story = { args: { state: 'Strong' } }
export const StrongPhone: Story = { args: { state: 'Strong' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const VeryStrong: Story = { args: { state: 'VeryStrong' } }
export const VeryStrongPhone: Story = { args: { state: 'VeryStrong' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const ConfirmPasswordDoesNotMatch: Story = { args: { state: 'ConfirmPasswordDoesNotMatch' } }
export const ConfirmPasswordDoesNotMatchPhone: Story = { args: { state: 'ConfirmPasswordDoesNotMatch' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const Submitting: Story = { args: { state: 'Submitting' } }
export const SubmittingPhone: Story = { args: { state: 'Submitting' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const NetworkOrServiceError: Story = { args: { state: 'NetworkOrServiceError' } }
export const NetworkOrServiceErrorPhone: Story = { args: { state: 'NetworkOrServiceError' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const ExpiredOrUsedLink: Story = { args: { state: 'ExpiredOrUsedLink' } }
export const ExpiredOrUsedLinkPhone: Story = { args: { state: 'ExpiredOrUsedLink' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const PasswordAccepted: Story = { args: { state: 'PasswordAccepted' } }
export const PasswordAcceptedPhone: Story = { args: { state: 'PasswordAccepted' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
