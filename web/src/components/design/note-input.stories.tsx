import type { Meta, StoryObj } from '@storybook/react'
import { NoteInput } from '@/components/design/note-input'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/NoteInput',
  component: NoteInput,
  args: { placeholder: 'Write a note…', disabled: false },
  argTypes: { disabled: { control: 'boolean' } },
} satisfies Meta<typeof NoteInput>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
