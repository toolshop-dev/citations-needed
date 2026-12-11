import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { ProvenanceCrossReferences } from '@/components/design/provenance-cross-references'
import { BOOKMARK_FIXTURE } from '@/test/bookmark-fixture'
import type { CrossReference } from '@/types/bookmarks'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const refs = BOOKMARK_FIXTURE.crossReferences as CrossReference

const meta = {
  title: 'Design/ProvenanceCrossReferences',
  component: ProvenanceCrossReferences,
  args: {
    crossReferences: refs,
    onOpenBookmark: fn(),
  },
} satisfies Meta<typeof ProvenanceCrossReferences>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const NoOtherBookmarks: Story = {
  args: { crossReferences: { ...refs, otherBookmarks: [] } },
}

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
