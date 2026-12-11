import type { Meta, StoryObj } from '@storybook/react'
import { Toggle } from '@/components/ui/toggle'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'UI/Toggle',
  component: Toggle,
  args: { children: 'Bold', variant: 'default', size: 'default', defaultPressed: false },
  argTypes: {
    variant: { control: 'select', options: ['default', 'outline'] },
    size: { control: 'select', options: ['sm', 'default', 'lg'] },
    defaultPressed: { control: 'boolean' },
  },
} satisfies Meta<typeof Toggle>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Pressed: Story = { args: { defaultPressed: true } }

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
