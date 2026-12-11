import type { Meta, StoryObj } from '@storybook/react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

// Styled as on the Design System page: ink background, sheet text.
function TooltipDemo({ triggerLabel, content, defaultOpen }: { triggerLabel: string; content: string; defaultOpen: boolean }) {
  return (
    <Tooltip defaultOpen={defaultOpen}>
      <TooltipTrigger render={<Button variant="outline">{triggerLabel}</Button>} />
      <TooltipContent className="rounded-[4px] bg-parchment-ink px-[9px] py-1.5 text-xs text-parchment-sheet">
        {content}
      </TooltipContent>
    </Tooltip>
  )
}

const meta = {
  title: 'UI/Tooltip',
  component: TooltipDemo,
  args: { triggerLabel: 'Hover for hint', content: 'Structure argument', defaultOpen: true },
  argTypes: { defaultOpen: { control: 'boolean' } },
} satisfies Meta<typeof TooltipDemo>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
