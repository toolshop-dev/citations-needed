import type { Meta, StoryObj } from '@storybook/react'
import { Textarea } from '@/components/ui/textarea'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'UI/Textarea',
  component: Textarea,
  args: { placeholder: 'Write something', disabled: false },
  argTypes: { disabled: { control: 'boolean' } },
} satisfies Meta<typeof Textarea>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
