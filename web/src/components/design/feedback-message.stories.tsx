import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { FEEDBACK_VARIANTS, FeedbackMessage } from '@/components/design/feedback-message'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/FeedbackMessage',
  component: FeedbackMessage,
  args: { variant: 'empty', onAction: fn() },
  argTypes: { variant: { control: 'select', options: FEEDBACK_VARIANTS } },
} satisfies Meta<typeof FeedbackMessage>

export default meta
type Story = StoryObj<typeof meta>

export const Empty: Story = { args: { variant: 'empty' } }
export const Error: Story = { args: { variant: 'error' } }
export const NoClaims: Story = { args: { variant: 'noClaims' } }

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
