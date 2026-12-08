import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { SubmitButton } from '@/components/design/submit-button'

const meta = {
  title: 'Design/SubmitButton',
  component: SubmitButton,
  args: { disabled: false, onClick: fn() },
  argTypes: { disabled: { control: 'boolean' } },
} satisfies Meta<typeof SubmitButton>

export default meta
type Story = StoryObj<typeof meta>

export const Enabled: Story = {}
export const Disabled: Story = { args: { disabled: true } }
