import type { Meta, StoryObj } from '@storybook/react'
import { AbstractDisclosure } from '@/components/design/abstract-disclosure'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const ABSTRACT =
  'This study reviews how bibliographic records were used to trace claims in policy documents. It reports on citation chains across three fields, notes where sources disagreed, and describes the limits of the sample. The authors argue that a claim is only as strong as the earliest source it names. They close with a short list of practices for checking that chain.'

const meta = {
  title: 'Design/AbstractDisclosure',
  component: AbstractDisclosure,
  args: { abstract: ABSTRACT },
} satisfies Meta<typeof AbstractDisclosure>

export default meta
type Story = StoryObj<typeof meta>

export const Collapsed: Story = {}
export const Expanded: Story = { args: { defaultExpanded: true } }
export const NoAbstract: Story = { args: { abstract: null } }

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
