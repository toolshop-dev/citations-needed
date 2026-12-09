import type { Meta, StoryObj } from '@storybook/react'
import { FallbackSearchList } from '@/components/design/fallback-search-list'

const meta = {
  title: 'Design/FallbackSearchList',
  component: FallbackSearchList,
  args: { queries: ['ferry emissions short routes', 'ferry electrification study'] },
} satisfies Meta<typeof FallbackSearchList>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
