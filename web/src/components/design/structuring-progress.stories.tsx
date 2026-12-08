import type { Meta, StoryObj } from '@storybook/react'
import { StructuringProgress } from '@/components/design/structuring-progress'

const meta = {
  title: 'Design/StructuringProgress',
  component: StructuringProgress,
  args: { className: 'max-w-md' },
} satisfies Meta<typeof StructuringProgress>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = { args: { className: 'max-w-md' } }
