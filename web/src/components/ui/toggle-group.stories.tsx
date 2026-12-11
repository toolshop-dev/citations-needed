import type { Meta, StoryObj } from '@storybook/react'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const ITEMS = ['bold', 'italic', 'underline']

function ToggleGroupDemo({ defaultValue, variant, size }: { defaultValue: string[]; variant: 'default' | 'outline'; size: 'sm' | 'default' | 'lg' }) {
  return (
    <ToggleGroup defaultValue={defaultValue} variant={variant} size={size} aria-label="Text style">
      {ITEMS.map((item) => (
        <ToggleGroupItem key={item} value={item} aria-label={item}>
          {item[0].toUpperCase() + item.slice(1)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

const meta = {
  title: 'UI/ToggleGroup',
  component: ToggleGroupDemo,
  args: { defaultValue: [], variant: 'default', size: 'default' },
  argTypes: {
    variant: { control: 'select', options: ['default', 'outline'] },
    size: { control: 'select', options: ['sm', 'default', 'lg'] },
    defaultValue: { control: 'object' },
  },
} satisfies Meta<typeof ToggleGroupDemo>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Pressed: Story = { args: { defaultValue: ['italic'] } }

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
