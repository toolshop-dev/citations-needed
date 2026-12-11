import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { ClaimTree } from '@/components/design/claim-tree'
import type { Claim } from '@/lib/claims'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const CLAIMS: Claim[] = [
  {
    id: 'supply',
    text: 'Housing supply is the main driver of rents',
    evidence: 'statistic',
    note: 'Give the vacancy rate for the last decade.',
    recency: 'recent',
  },
  { id: 'zoning', text: 'Zoning limits how many homes get built', evidence: 'source' },
  { id: 'demand', text: 'Demand is growing faster than supply', evidence: 'counter' },
  { id: 'emissions', text: 'Building near transit cuts emissions', evidence: 'logic-gap' },
  { id: 'character', text: 'New buildings change the character of older streets', evidence: 'holds' },
]

const meta = {
  title: 'Design/ClaimTree',
  component: ClaimTree,
  args: {
    claims: CLAIMS,
    selectedClaimId: null,
    searchingClaimId: null,
    onFindReading: fn(),
  },
  argTypes: {
    selectedClaimId: { control: 'text' },
    searchingClaimId: { control: 'text' },
  },
} satisfies Meta<typeof ClaimTree>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
