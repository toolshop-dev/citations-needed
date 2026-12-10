import type { FC } from 'react'
import { cleanup, render } from '@testing-library/react'
import { composeStories, setProjectAnnotations } from '@storybook/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as previewModule from '../../.storybook/preview'

setProjectAnnotations([previewModule.default])

// Every story file and the story exports it must provide (criterion 3).
const EXPECTED: Record<string, string[]> = {
  'components/ui/button.stories.tsx': ['Default', 'Outline', 'Ghost', 'DestructiveGhost', 'Submit', 'Disabled'],
  'components/design/submit-button.stories.tsx': ['Enabled', 'Disabled'],
  'components/design/bookmark-toggle.stories.tsx': ['Saved', 'Unsaved'],
  'components/design/reading-status.stories.tsx': ['ToRead', 'Read', 'Used', 'Rejected'],
  'components/design/note-input.stories.tsx': ['Default'],
  'components/design/select-field.stories.tsx': ['Default'],
  'components/design/search-progress.stories.tsx': ['Planning', 'Searching', 'Selection'],
  'components/design/structuring-progress.stories.tsx': ['Default'],
  'components/design/argument-skeleton-row.stories.tsx': ['Default'],
  'components/design/feedback-message.stories.tsx': ['Empty', 'Error', 'NoClaims'],
  'components/design/evidence-badge.stories.tsx': ['AllValues', 'StatisticNeeded', 'SourceNeeded', 'CounterArgument', 'LogicGap', 'Assumption', 'HoldsAsStated'],
  'components/ui/input.stories.tsx': ['Default'],
  'components/ui/textarea.stories.tsx': ['Default'],
  'components/ui/input-group.stories.tsx': ['WithSubmitAddon'],
  'components/ui/tooltip.stories.tsx': ['Default'],
  'components/ui/toggle-group.stories.tsx': ['Default', 'Pressed'],
  'components/ui/toggle.stories.tsx': ['Default', 'Pressed'],
  'components/design/reading-pane.stories.tsx': ['Searching', 'Results', 'FewMatches', 'NoMatches', 'NoRecords', 'Error', 'Phone'],
  'components/design/reading-workspace.stories.tsx': ['Closed', 'Open'],
  'components/design/reading-toolbar.stories.tsx': ['Default'],
  'components/design/catalogue-hint.stories.tsx': ['Default'],
  'components/design/reading-result.stories.tsx': ['Saved', 'Unsaved'],
  'components/design/fallback-search-list.stories.tsx': ['Default'],
  'components/design/argument-list-row.stories.tsx': ['Desktop', 'Phone'],
  'components/design/argument-composer.stories.tsx': ['Default', 'Empty'],
  'components/design/source-argument-card.stories.tsx': ['Collapsed', 'Expanded', 'Structuring'],
  'components/design/claim-row.stories.tsx': ['Selected', 'Searching', 'Unflagged', 'Saved', 'Flagged'],
  'components/design/claim-tree.stories.tsx': ['Default'],
  'components/design/passage-linker.stories.tsx': ['Default', 'Error'],
  'components/ui/collapsible.stories.tsx': ['Default'],
}

const modules = import.meta.glob<Record<string, unknown>>('../components/**/*.stories.tsx', { eager: true })
const moduleFor = (rel: string) => {
  const key = Object.keys(modules).find((k) => k.endsWith(`/${rel}`))
  if (!key) throw new Error(`missing story file ${rel}`)
  return modules[key]
}

afterEach(() => cleanup())

// A composed story is a component that also carries its resolved args.
type ComposedStory = FC & { args: Record<string, unknown> }

function storyFor(rel: string, name: string): ComposedStory {
  const composed = composeStories(moduleFor(rel) as Parameters<typeof composeStories>[0]) as unknown as Record<string, ComposedStory>
  return composed[name]
}

describe('criterion 3: stories exist for every primitive state', () => {
  for (const [rel, names] of Object.entries(EXPECTED)) {
    it(`${rel} exports ${names.join(', ')}`, () => {
      const exported = Object.keys(moduleFor(rel)).filter((k) => k !== 'default').sort()
      expect(exported).toEqual([...names].sort())
    })
  }
})

describe('criterion 4: every story takes args', () => {
  for (const [rel, names] of Object.entries(EXPECTED)) {
    for (const name of names) {
      it(`${rel} > ${name} has args`, () => {
        expect(Object.keys(storyFor(rel, name).args).length).toBeGreaterThan(0)
      })
    }
  }
})

describe('criterion 5: every story mounts without throwing or console errors', () => {
  for (const [rel, names] of Object.entries(EXPECTED)) {
    for (const name of names) {
      it(`${rel} > ${name}`, () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
        try {
          const Story = storyFor(rel, name)
          expect(() => render(<Story />)).not.toThrow()
          expect(errorSpy).not.toHaveBeenCalled()
        } finally {
          errorSpy.mockRestore()
        }
      })
    }
  }
})

describe('input group story copy', () => {
  it('the WithSubmitAddon placeholder is the composer copy', () => {
    const Story = storyFor('components/ui/input-group.stories.tsx', 'WithSubmitAddon')
    const { getByPlaceholderText } = render(<Story />)
    expect(getByPlaceholderText('Write your argument…')).toBeTruthy()
  })
})
