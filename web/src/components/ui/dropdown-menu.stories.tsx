import type { Meta, StoryObj } from '@storybook/react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

// Story wrapper: the primitive has no props of its own to vary.
function DropdownMenuDemo({ label }: { label: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="rounded-[var(--radius)] border border-border bg-card px-2.5 py-1.5 text-sm text-parchment-accent">
        {label}
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem>First item</DropdownMenuItem>
        <DropdownMenuItem>Second item</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const meta = {
  title: 'UI/DropdownMenu',
  component: DropdownMenuDemo,
  args: { label: 'Menu' },
} satisfies Meta<typeof DropdownMenuDemo>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
