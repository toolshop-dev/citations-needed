import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { BookmarkRow } from '@/components/design/bookmark-row'
import { BOOKMARK_FIXTURE } from '@/test/bookmark-fixture'

const meta = {
  title: 'Design/BookmarkRow',
  component: BookmarkRow,
  args: { bookmark: BOOKMARK_FIXTURE, selected: false, onSelect: fn() },
} satisfies Meta<typeof BookmarkRow>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Selected: Story = { args: { selected: true } }
