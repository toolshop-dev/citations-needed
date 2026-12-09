import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { ClaimTree } from '@/components/design/claim-tree'
import type { Claim } from '@/lib/claims'

const CLAIMS: Claim[] = [
  {
    id: 'supply',
    text: 'Housing supply is the main driver of rents',
    evidence: 'statistic',
    note: 'Give the vacancy rate for the last decade.',
    recency: 'recent',
    subclaims: [
      { id: 'zoning', text: 'Zoning limits how many homes get built', evidence: 'source', subclaims: [] },
      {
        id: 'demand',
        text: 'Demand is growing faster than supply',
        evidence: 'counter',
        subclaims: [
          { id: 'jobs', text: 'Jobs are concentrated in a few districts', evidence: 'assumption', subclaims: [] },
        ],
      },
    ],
  },
  {
    id: 'emissions',
    text: 'Building near transit cuts emissions',
    evidence: 'logic-gap',
    subclaims: [],
  },
  {
    id: 'character',
    text: 'New buildings change the character of older streets',
    evidence: 'holds',
    subclaims: [],
  },
]

const meta = {
  title: 'Design/ClaimTree',
  component: ClaimTree,
  args: {
    claims: CLAIMS,
    selectedClaimId: null,
    searchingClaimId: null,
    savedClaimIds: [],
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
