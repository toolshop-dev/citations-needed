import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { ClaimRow } from '@/components/design/claim-row'
import { CLAIM_ROW_STATES } from '@/components/design/claim-row-state'

const meta = {
  title: 'Design/ClaimRow',
  component: ClaimRow,
  args: {
    text: 'Rents rise when supply is short',
    evidence: 'statistic',
    state: 'flagged',
    note: 'Give the vacancy rate for the last decade.',
    recency: 'recent',
    subclaimCount: 0,
    readingSaved: false,
    onFindReading: fn(),
  },
  argTypes: {
    state: { control: 'select', options: [...CLAIM_ROW_STATES] },
    evidence: {
      control: 'select',
      options: ['statistic', 'source', 'counter', 'assumption', 'logic-gap', 'holds'],
    },
    recency: { control: 'select', options: [undefined, 'recent', 'foundational'] },
    subclaimCount: { control: 'number' },
  },
} satisfies Meta<typeof ClaimRow>

export default meta
type Story = StoryObj<typeof meta>

export const Parent: Story = {
  args: { state: 'parent', subclaimCount: 2, recency: undefined, note: undefined },
  render: (args) => (
    <ClaimRow {...args}>
      <ClaimRow text="A sub-claim" evidence="source" state="nested" />
    </ClaimRow>
  ),
}
export const Nested: Story = { args: { state: 'nested', evidence: 'source', recency: undefined } }
export const Selected: Story = { args: { state: 'selected' } }
export const Searching: Story = { args: { state: 'searching' } }
export const Unflagged: Story = { args: { state: 'unflagged', evidence: 'holds', note: undefined, recency: undefined } }
export const NestedCounter: Story = {
  args: { state: 'nested-counter', subclaimCount: 1, readingSaved: true },
  render: (args) => (
    <ClaimRow {...args}>
      <ClaimRow text="A sub-claim" evidence="source" state="nested" />
    </ClaimRow>
  ),
}
export const Flagged: Story = {}
