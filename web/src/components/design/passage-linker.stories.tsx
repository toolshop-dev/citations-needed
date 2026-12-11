import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { PassageLinker } from '@/components/design/passage-linker'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const CLAIMS = [
  { id: '1', text: 'Coffee improves focus.' },
  { id: '2', text: 'Caffeine blocks adenosine.' },
]

const meta = {
  title: 'Design/PassageLinker',
  component: PassageLinker,
  args: { quote: 'Caffeine blocks adenosine.', claims: CLAIMS, busy: false, error: null, onLink: fn(), onClear: fn() },
} satisfies Meta<typeof PassageLinker>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Error: Story = { args: { error: 'Could not link this passage. Try again.' } }

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
