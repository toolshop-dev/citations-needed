import type { Meta, StoryObj } from '@storybook/react'
import { CatalogueHint } from '@/components/design/catalogue-hint'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/CatalogueHint',
  component: CatalogueHint,
  args: { libraryHref: 'https://example.org/library-search' },
} satisfies Meta<typeof CatalogueHint>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
