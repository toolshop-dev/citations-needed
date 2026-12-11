import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { SelectField } from '@/components/design/select-field'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/SelectField',
  component: SelectField,
  args: {
    label: 'Model',
    value: 'opt1',
    onValueChange: fn(),
    options: [
      { value: 'opt1', label: 'Provider option 1' },
      { value: 'opt2', label: 'Provider option 2' },
      { value: 'opt3', label: 'Provider option 3' },
    ],
  },
  argTypes: { label: { control: 'text' } },
} satisfies Meta<typeof SelectField>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
