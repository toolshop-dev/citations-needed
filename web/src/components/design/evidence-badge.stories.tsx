import type { Meta, StoryObj } from '@storybook/react'
import { EvidenceBadge, EVIDENCE_VALUES } from '@/components/design/evidence-badge'

const meta = {
  title: 'Design/EvidenceBadge',
  component: EvidenceBadge,
  args: { value: 'Statistic needed' },
  argTypes: { value: { control: 'select', options: EVIDENCE_VALUES } },
} satisfies Meta<typeof EvidenceBadge>

export default meta
type Story = StoryObj<typeof meta>

export const StatisticNeeded: Story = { args: { value: 'Statistic needed' } }
export const SourceNeeded: Story = { args: { value: 'Source needed' } }
export const CounterArgument: Story = { args: { value: 'Counter-argument' } }
export const LogicGap: Story = { args: { value: 'Logic gap' } }
export const Assumption: Story = { args: { value: 'Assumption' } }
export const HoldsAsStated: Story = { args: { value: 'Holds as stated' } }
