import type { Meta, StoryObj } from '@storybook/react'
import { CatalogueHint } from '@/components/design/catalogue-hint'

const meta = {
  title: 'Design/CatalogueHint',
  component: CatalogueHint,
  args: { libraryHref: 'https://example.org/library-search' },
} satisfies Meta<typeof CatalogueHint>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
