import type { Meta, StoryObj } from '@storybook/react'
import { phoneWidth, phonePreview } from '@/stories/phone-width'
import { SignInScreen } from './sign-in'

const meta = {
  title: 'Auth/Sign in',
  component: SignInScreen,
  args: { state: 'Empty' },
} satisfies Meta<typeof SignInScreen>

export default meta
type Story = StoryObj<typeof meta>

// Pen states (citations-needed.pen, page Authentication), one export per state and one Phone export each.
export const Empty: Story = { args: { state: 'Empty' } }
export const EmptyPhone: Story = { args: { state: 'Empty' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const EmailFocused: Story = { args: { state: 'EmailFocused' } }
export const EmailFocusedPhone: Story = { args: { state: 'EmailFocused' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const Ready: Story = { args: { state: 'Ready' } }
export const ReadyPhone: Story = { args: { state: 'Ready' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const PasswordFocused: Story = { args: { state: 'PasswordFocused' } }
export const PasswordFocusedPhone: Story = { args: { state: 'PasswordFocused' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const ForgotPasswordLinkFocused: Story = { args: { state: 'ForgotPasswordLinkFocused' } }
export const ForgotPasswordLinkFocusedPhone: Story = { args: { state: 'ForgotPasswordLinkFocused' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const SignInButtonFocused: Story = { args: { state: 'SignInButtonFocused' } }
export const SignInButtonFocusedPhone: Story = { args: { state: 'SignInButtonFocused' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const EmptyEmail: Story = { args: { state: 'EmptyEmail' } }
export const EmptyEmailPhone: Story = { args: { state: 'EmptyEmail' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const EmptyPassword: Story = { args: { state: 'EmptyPassword' } }
export const EmptyPasswordPhone: Story = { args: { state: 'EmptyPassword' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const BothFieldsEmpty: Story = { args: { state: 'BothFieldsEmpty' } }
export const BothFieldsEmptyPhone: Story = { args: { state: 'BothFieldsEmpty' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const BadEmailFormat: Story = { args: { state: 'BadEmailFormat' } }
export const BadEmailFormatPhone: Story = { args: { state: 'BadEmailFormat' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const WrongEmailOrPassword: Story = { args: { state: 'WrongEmailOrPassword' } }
export const WrongEmailOrPasswordPhone: Story = { args: { state: 'WrongEmailOrPassword' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const TooManyAttempts: Story = { args: { state: 'TooManyAttempts' } }
export const TooManyAttemptsPhone: Story = { args: { state: 'TooManyAttempts' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const Submitting: Story = { args: { state: 'Submitting' } }
export const SubmittingPhone: Story = { args: { state: 'Submitting' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const NetworkOrServiceError: Story = { args: { state: 'NetworkOrServiceError' } }
export const NetworkOrServiceErrorPhone: Story = { args: { state: 'NetworkOrServiceError' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
