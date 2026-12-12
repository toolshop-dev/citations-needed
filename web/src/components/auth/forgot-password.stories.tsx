import type { Meta, StoryObj } from '@storybook/react'
import { phoneWidth, phonePreview } from '@/stories/phone-width'
import { ForgotPasswordScreen } from './forgot-password'

const meta = {
  title: 'Auth/Forgot password',
  component: ForgotPasswordScreen,
  args: { state: 'Empty' },
} satisfies Meta<typeof ForgotPasswordScreen>

export default meta
type Story = StoryObj<typeof meta>

// Pen states (citations-needed.pen, page Authentication), one export per state and one Phone export each.
export const Empty: Story = { args: { state: 'Empty' } }
export const EmptyPhone: Story = { args: { state: 'Empty' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const Ready: Story = { args: { state: 'Ready' } }
export const ReadyPhone: Story = { args: { state: 'Ready' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const EmptyEmail: Story = { args: { state: 'EmptyEmail' } }
export const EmptyEmailPhone: Story = { args: { state: 'EmptyEmail' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const BadEmailFormat: Story = { args: { state: 'BadEmailFormat' } }
export const BadEmailFormatPhone: Story = { args: { state: 'BadEmailFormat' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const TooManyRequests: Story = { args: { state: 'TooManyRequests' } }
export const TooManyRequestsPhone: Story = { args: { state: 'TooManyRequests' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const Submitting: Story = { args: { state: 'Submitting' } }
export const SubmittingPhone: Story = { args: { state: 'Submitting' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const NetworkOrServiceError: Story = { args: { state: 'NetworkOrServiceError' } }
export const NetworkOrServiceErrorPhone: Story = { args: { state: 'NetworkOrServiceError' }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
