import type { Meta, StoryObj } from '@storybook/react'
import { SourceArgumentCard } from '@/components/design/source-argument-card'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const LONG_TEXT =
  'Cities should build more housing. When supply is short, rents rise faster than wages, and families move out to places with longer commutes. ' +
  'More homes near jobs and transit would ease prices, keep neighbourhoods mixed and cut emissions from driving. ' +
  'Critics say new building brings traffic and changes the character of older streets, but those costs are smaller than the cost of pricing people out. ' +
  'Zoning rules are the main thing that limits how many homes can be built, so changing them is the most direct lever a council has.'

const meta = {
  title: 'Design/SourceArgumentCard',
  component: SourceArgumentCard,
  args: { text: LONG_TEXT, structuring: false },
  argTypes: {
    text: { control: 'text' },
    structuring: { control: 'boolean' },
  },
} satisfies Meta<typeof SourceArgumentCard>

export default meta
type Story = StoryObj<typeof meta>

export const Collapsed: Story = {}
// The reveal control, shown while the reading pane clips the source in the overlay.
export const Expanded: Story = { args: { onReveal: () => {} } }
export const Structuring: Story = { args: { structuring: true } }

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { args: { presentation: 'dialog' }, decorators: [phoneWidth], parameters: phonePreview }
