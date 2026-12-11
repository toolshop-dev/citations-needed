import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { BookmarkDetail } from '@/components/design/bookmark-detail'
import { BOOKMARK_FIXTURE } from '@/test/bookmark-fixture'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/BookmarkDetail',
  component: BookmarkDetail,
  args: {
    bookmark: BOOKMARK_FIXTURE,
    onStatusChange: fn(),
    onAddNote: fn(),
    onDeleteNote: fn(),
    onRemove: fn(),
    onOpenBookmark: fn(),
  },
} satisfies Meta<typeof BookmarkDetail>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const NoAbstract: Story = { args: { bookmark: { ...BOOKMARK_FIXTURE, abstract: null } } }

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
