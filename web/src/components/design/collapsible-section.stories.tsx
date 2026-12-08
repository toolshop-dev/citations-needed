import type { Meta, StoryObj } from '@storybook/react'
import { CollapsibleSection } from '@/components/design/collapsible-section'

const meta = {
  title: 'Design/CollapsibleSection',
  component: CollapsibleSection,
  args: {
    title: 'How this was found',
    children: 'Section body text shown when the section is open.',
    defaultOpen: false,
  },
} satisfies Meta<typeof CollapsibleSection>

export default meta
type Story = StoryObj<typeof meta>

export const Closed: Story = {}
export const Open: Story = { args: { defaultOpen: true } }
