import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react'
import { SettingsStageRow } from '@/components/design/settings-stage-row'
import { phonePreview } from '@/stories/phone-width'

const meta = {
  title: 'Design/SettingsStageRow',
  component: SettingsStageRow,
  args: {
    variant: 'desktop',
    number: '03',
    stage: 'Selection (reads abstracts)',
    model: 'model-b',
    modelOptions: [
      { value: 'model-a', label: 'Model A' },
      { value: 'model-b', label: 'Model B' },
      { value: 'model-c', label: 'Model C' },
    ],
    effort: 'medium',
    onModelChange: fn(),
    onEffortChange: fn(),
  },
  argTypes: { variant: { control: 'inline-radio', options: ['desktop', 'phone'] } },
} satisfies Meta<typeof SettingsStageRow>

export default meta
type Story = StoryObj<typeof meta>

export const Desktop: Story = {}
export const Phone: Story = { args: { variant: 'phone' }, parameters: phonePreview }
