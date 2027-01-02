import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { BookmarksView } from '@/components/design/bookmarks-view'
import { NO_FILTERS } from '@/components/design/bookmark-filters'
import { BOOKMARK_FIXTURE, BOOKMARK_LIST } from '@/test/bookmark-fixture'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/BookmarksView',
  component: BookmarksView,
  args: {
    bookmarks: BOOKMARK_LIST,
    layout: 'split',
    selectedId: BOOKMARK_FIXTURE.id,
    onSelect: fn(),
    onBack: fn(),
    onOpenBookmark: fn(),
    onStatusChange: fn(),
    onAddNote: fn(),
    onDeleteNote: fn(),
    onRemove: fn(),
    onExport: fn(),
    initialFilters: NO_FILTERS,
  },
  argTypes: { layout: { control: 'inline-radio', options: ['split', 'stack'] } },
} satisfies Meta<typeof BookmarksView>

export default meta
type Story = StoryObj<typeof meta>

export const Split: Story = {}
export const StackList: Story = { args: { layout: 'stack', selectedId: null } }
export const StackDetail: Story = { args: { layout: 'stack', selectedId: BOOKMARK_FIXTURE.id } }
export const NoBookmarks: Story = { args: { bookmarks: [], selectedId: null } }
export const NoMatches: Story = {
  args: { selectedId: null, initialFilters: { ...NO_FILTERS, evidenceType: 'Observational' } },
}

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
