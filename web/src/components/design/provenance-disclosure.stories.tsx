import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { ProvenanceDisclosure } from '@/components/design/provenance-disclosure'
import { BOOKMARK_FIXTURE } from '@/test/bookmark-fixture'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/ProvenanceDisclosure',
  component: ProvenanceDisclosure,
  args: {
    provenance: BOOKMARK_FIXTURE.provenance,
    crossReferences: BOOKMARK_FIXTURE.crossReferences,
    onOpenBookmark: fn(),
    defaultOpen: false,
  },
} satisfies Meta<typeof ProvenanceDisclosure>

export default meta
type Story = StoryObj<typeof meta>

export const Closed: Story = {}
export const Open: Story = { args: { defaultOpen: true } }

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
