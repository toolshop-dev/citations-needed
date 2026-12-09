import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { ProvenanceCrossReferences } from '@/components/design/provenance-cross-references'
import { BOOKMARK_FIXTURE } from '@/test/bookmark-fixture'

const meta = {
  title: 'Design/ProvenanceCrossReferences',
  component: ProvenanceCrossReferences,
  args: {
    crossReferences: BOOKMARK_FIXTURE.provenance.crossReferences,
    currentClaimId: BOOKMARK_FIXTURE.claimId,
    onOpenBookmark: fn(),
  },
} satisfies Meta<typeof ProvenanceCrossReferences>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const NoOtherBookmarks: Story = {
  args: { crossReferences: { ...BOOKMARK_FIXTURE.provenance.crossReferences, otherBookmarks: [] } },
}
