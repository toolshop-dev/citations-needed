import type { Meta, StoryObj } from '@storybook/react'
import { ReadingPane, ReadingWorkspace } from '@/components/design/reading-pane'
import { fn } from 'storybook/test'
import { phoneWidth, phonePreview } from '@/stories/phone-width'

const source = (
  <div className="rounded-[var(--radius)] border border-border bg-card p-4 text-[13px] text-parchment-muted-ink">
    Source argument placeholder
  </div>
)

const tree = (
  <div className="rounded-[var(--radius)] border border-border bg-card p-4 text-[13px] text-parchment-muted-ink">
    Claim tree placeholder
  </div>
)

const pane = (
  <ReadingPane
    claimText="Ferries cut emissions on short routes"
    evidence="source"
    recency="Published 2021 or later"
    presentation="inline"
    open
    onClose={fn()}
    onSearchAgain={fn()}
    onSearchAgainWithoutCache={fn()}
    libraryHref="https://example.org/library-search"
    state={{ kind: 'ready' }}
    results={[]}
    noRecords
    fallbackQueries={['ferry emissions short routes']}
    onToggleBookmark={fn()}
  />
)

const meta = {
  title: 'Design/ReadingWorkspace',
  component: ReadingWorkspace,
  args: { source, tree, pane, paneOpen: false },
  argTypes: { paneOpen: { control: 'boolean' } },
} satisfies Meta<typeof ReadingWorkspace>

export default meta
type Story = StoryObj<typeof meta>

export const Closed: Story = { args: { paneOpen: false } }
export const Open: Story = { args: { paneOpen: true } }

// Phone width (390 px): the same story in the narrow layout.
export const Phone: Story = { decorators: [phoneWidth], parameters: phonePreview }
