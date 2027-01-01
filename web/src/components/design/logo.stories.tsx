import type { Meta, StoryObj } from '@storybook/react'
import { BrandLockup, BrandMark, type MarkSize } from '@/components/design/logo'

const meta = {
  title: 'Design/Logo',
  component: BrandLockup,
  args: { variant: 'standard' },
  argTypes: { variant: { control: 'inline-radio', options: ['sidebar', 'compact', 'standard', 'display'] } },
} satisfies Meta<typeof BrandLockup>

export default meta
type Story = StoryObj<typeof meta>

export const Sidebar: Story = { args: { variant: 'sidebar' } }
export const Compact: Story = { args: { variant: 'compact' } }
export const Standard: Story = { args: { variant: 'standard' } }
export const Display: Story = { args: { variant: 'display' } }

// Every mark size, each exported from the pen at its own pixel size.
const MARK_SIZES: MarkSize[] = [16, 20, 24, 32, 48]

export const MarkSizes: Story = {
  render: () => (
    <div className="flex flex-wrap items-end gap-6">
      {MARK_SIZES.map((size) => (
        <div key={size} className="flex flex-col items-center gap-2 text-[12px] text-parchment-muted-ink">
          <BrandMark size={size} />
          <span>{size} px</span>
        </div>
      ))}
    </div>
  ),
}
