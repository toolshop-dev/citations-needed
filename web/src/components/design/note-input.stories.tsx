import type { Meta, StoryObj } from '@storybook/react'
import { NoteInput } from '@/components/design/note-input'

const meta = {
  title: 'Design/NoteInput',
  component: NoteInput,
  args: { placeholder: 'Write a note…', disabled: false },
  argTypes: { disabled: { control: 'boolean' } },
} satisfies Meta<typeof NoteInput>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
