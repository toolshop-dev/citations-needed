import type { Meta, StoryObj } from '@storybook/react'
import { Input } from '@/components/ui/input'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'UI/Input',
  component: Input,
  args: { placeholder: 'Plain input', disabled: false },
  argTypes: { disabled: { control: 'boolean' } },
} satisfies Meta<typeof Input>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
