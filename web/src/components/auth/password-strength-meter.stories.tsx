import type { Meta, StoryObj } from '@storybook/react'
import { phoneWidth, phonePreview } from '@/stories/phone-width'
import { PasswordStrengthMeter } from './password-strength-meter'

const meta = {
  title: 'Auth/Password strength meter',
  component: PasswordStrengthMeter,
  args: { score: 0 },
} satisfies Meta<typeof PasswordStrengthMeter>

export default meta
type Story = StoryObj<typeof meta>

// One export per zxcvbn score (0 to 4), each with a Phone export at 390 px.
export const TooWeak: Story = { args: { score: 0 } }
export const TooWeakPhone: Story = { args: { score: 0 }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const Weak: Story = { args: { score: 1 } }
export const WeakPhone: Story = { args: { score: 1 }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const Fair: Story = { args: { score: 2 } }
export const FairPhone: Story = { args: { score: 2 }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const Strong: Story = { args: { score: 3 } }
export const StrongPhone: Story = { args: { score: 3 }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
export const VeryStrong: Story = { args: { score: 4 } }
export const VeryStrongPhone: Story = { args: { score: 4 }, decorators: [phoneWidth], parameters: { ...phonePreview, layout: 'fullscreen' } }
