import type { Meta, StoryObj } from '@storybook/react'
import { EvidenceBadge } from '@/components/design/evidence-badge'
import { EVIDENCE_TYPES, type EvidenceType } from '@/lib/claims'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

// The order of the pen's Evidence badge variants, which differs from lib/claims.
const PEN_ORDER: EvidenceType[] = ['statistic', 'source', 'counter', 'logic-gap', 'assumption', 'holds']

const meta = {
  title: 'Design/EvidenceBadge',
  component: EvidenceBadge,
  args: { evidence: 'statistic' },
  argTypes: {
    evidence: { control: 'select', options: [...EVIDENCE_TYPES] },
  },
} satisfies Meta<typeof EvidenceBadge>

export default meta
type Story = StoryObj<typeof meta>

export const AllValues: Story = {
  render: () => (
    <div className="flex flex-wrap items-start gap-2">
      {PEN_ORDER.map((evidence) => (
        <EvidenceBadge key={evidence} evidence={evidence} />
      ))}
    </div>
  ),
}

export const StatisticNeeded: Story = { args: { evidence: 'statistic' } }
export const SourceNeeded: Story = { args: { evidence: 'source' } }
export const CounterArgument: Story = { args: { evidence: 'counter' } }
export const LogicGap: Story = { args: { evidence: 'logic-gap' } }
export const Assumption: Story = { args: { evidence: 'assumption' } }
export const HoldsAsStated: Story = { args: { evidence: 'holds' } }

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
