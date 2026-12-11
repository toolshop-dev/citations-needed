import type { Meta, StoryObj } from '@storybook/react'
import { SubmitButton } from '@/components/design/submit-button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

// Same overrides as the Design System page: fixed height and card background.
function InputGroupWithSubmit({
  placeholder,
  submitDisabled,
}: {
  placeholder: string
  submitDisabled: boolean
}) {
  return (
    <InputGroup className="!h-11 !bg-card rounded-[var(--radius)] border-border">
      <InputGroupInput placeholder={placeholder} />
      <InputGroupAddon align="inline-end">
        <SubmitButton disabled={submitDisabled} />
      </InputGroupAddon>
    </InputGroup>
  )
}

const meta = {
  title: 'UI/InputGroup',
  component: InputGroupWithSubmit,
  args: {
    placeholder: 'Paste or describe an argument. Ramble if you like.',
    submitDisabled: true,
  },
  argTypes: { submitDisabled: { control: 'boolean' } },
} satisfies Meta<typeof InputGroupWithSubmit>

export default meta
type Story = StoryObj<typeof meta>

export const WithSubmitAddon: Story = {}

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
