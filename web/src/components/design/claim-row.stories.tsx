import { fn, userEvent } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { ClaimRow } from '@/components/design/claim-row'
import { CLAIM_ROW_STATES } from '@/components/design/claim-row-state'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/ClaimRow',
  component: ClaimRow,
  args: {
    text: 'Rents rise when supply is short',
    evidence: 'statistic',
    state: 'flagged',
    note: 'Give the vacancy rate for the last decade.',
    recency: 'recent',
    onFindReading: fn(),
  },
  argTypes: {
    state: { control: 'select', options: [...CLAIM_ROW_STATES] },
    evidence: {
      control: 'select',
      options: ['statistic', 'source', 'counter', 'assumption', 'logic-gap', 'holds'],
    },
    recency: { control: 'select', options: [undefined, 'recent', 'foundational'] },
  },
} satisfies Meta<typeof ClaimRow>

export default meta
type Story = StoryObj<typeof meta>

export const Selected: Story = { args: { state: 'selected' } }
export const Searching: Story = { args: { state: 'searching' } }
export const Unflagged: Story = { args: { state: 'unflagged', evidence: 'holds', note: undefined, recency: undefined } }
export const Flagged: Story = {}
export const Statistic: Story = { args: { state: 'flagged', evidence: 'statistic' } }

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }

// Interaction states: each play function puts the first button in the state, then leaves it for the canvas.
export const Hover: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.hover(canvasElement.querySelector('button') as HTMLElement)
  },
}
export const FocusVisible: Story = {
  play: async () => {
    await userEvent.tab()
  },
}
export const Pressed: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.pointer({ keys: '[MouseLeft>]', target: canvasElement.querySelector('button') as HTMLElement })
  },
}
