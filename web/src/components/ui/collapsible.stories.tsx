import type { Meta, StoryObj } from '@storybook/react'
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@/components/ui/collapsible'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

type CollapsibleDemoProps = {
  label: string
  body: string
  defaultOpen: boolean
}

function CollapsibleDemo({ label, body, defaultOpen }: CollapsibleDemoProps) {
  return (
    <Collapsible defaultOpen={defaultOpen} className="w-80 rounded-[var(--radius)] border border-border bg-card p-3">
      <CollapsibleTrigger className="text-sm font-semibold text-parchment-accent">{label}</CollapsibleTrigger>
      <CollapsiblePanel className="pt-2 text-sm text-parchment-muted-ink">{body}</CollapsiblePanel>
    </Collapsible>
  )
}

const meta = {
  title: 'UI/Collapsible',
  component: CollapsibleDemo,
  args: {
    label: 'Show provenance',
    body: 'Source: council housing survey, 2025.',
    defaultOpen: false,
  },
  argTypes: {
    label: { control: 'text' },
    body: { control: 'text' },
    defaultOpen: { control: 'boolean' },
  },
} satisfies Meta<typeof CollapsibleDemo>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
