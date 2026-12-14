import type { FC } from 'react'
import { cleanup, render } from '@testing-library/react'
import { composeStories, setProjectAnnotations } from '@storybook/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as previewModule from '../../.storybook/preview'

setProjectAnnotations([previewModule.default])

// Every story file and the story exports it must provide (criterion 3).
const EXPECTED: Record<string, string[]> = {
  'components/ui/button.stories.tsx': ['Default', 'Outline', 'Ghost', 'DestructiveGhost', 'Submit', 'Disabled', 'Hover', 'FocusVisible', 'Pressed', 'Phone'],
  'components/design/submit-button.stories.tsx': ['Enabled', 'Disabled', 'Phone'],
  'components/design/account-menu.stories.tsx': ['Closed', 'Open', 'FocusVisible', 'ClosedPhone', 'OpenPhone', 'FocusVisiblePhone'],
  'components/design/app-sidebar.stories.tsx': ['Expanded', 'Collapsed'],
  'components/design/bookmark-toggle.stories.tsx': ['Saved', 'Unsaved', 'Phone', 'Hover', 'FocusVisible', 'Pressed', 'Disabled'],
  'components/design/reading-status.stories.tsx': ['ToRead', 'Read', 'Used', 'Rejected', 'Phone'],
  'components/design/note-input.stories.tsx': ['Default', 'Phone'],
  'components/design/select-field.stories.tsx': ['Default', 'Phone'],
  'components/design/search-progress.stories.tsx': ['Planning', 'Searching', 'Selection', 'Phone'],
  'components/design/structuring-progress.stories.tsx': ['Default', 'Phone'],
  'components/design/argument-skeleton-row.stories.tsx': ['Default', 'Phone'],
  'components/design/feedback-message.stories.tsx': ['Empty', 'Error', 'NoClaims', 'Phone'],
  'components/design/evidence-badge.stories.tsx': ['AllValues', 'StatisticNeeded', 'SourceNeeded', 'CounterArgument', 'LogicGap', 'Assumption', 'HoldsAsStated', 'Phone'],
  'components/ui/input.stories.tsx': ['Default', 'Phone'],
  'components/ui/textarea.stories.tsx': ['Default', 'Phone'],
  'components/ui/input-group.stories.tsx': ['WithSubmitAddon', 'Phone'],
  'components/ui/tooltip.stories.tsx': ['Default', 'Phone'],
  'components/ui/toggle-group.stories.tsx': ['Default', 'Pressed', 'Phone'],
  'components/ui/toggle.stories.tsx': ['Default', 'Pressed', 'Phone'],
  'components/design/reading-pane.stories.tsx': ['Searching', 'Results', 'FewMatches', 'NoMatches', 'NoRecords', 'Error', 'Phone'],
  'components/design/reading-workspace.stories.tsx': ['Closed', 'Open', 'Phone'],
  'components/design/reading-toolbar.stories.tsx': ['Default', 'Phone', 'Hover', 'FocusVisible', 'Pressed'],
  'components/design/catalogue-hint.stories.tsx': ['Default', 'Phone'],
  'components/design/reading-result.stories.tsx': ['Saved', 'Unsaved', 'Phone'],
  'components/design/fallback-search-list.stories.tsx': ['Default', 'Phone'],
  'components/design/argument-list-row.stories.tsx': ['Desktop', 'Phone'],
  'components/design/argument-composer.stories.tsx': ['Default', 'Empty', 'Phone'],
  'components/design/source-argument-card.stories.tsx': ['Collapsed', 'Expanded', 'Structuring', 'Phone'],
  'components/design/claim-row.stories.tsx': ['Selected', 'Searching', 'Unflagged', 'Flagged', 'Statistic', 'Phone', 'Hover', 'FocusVisible', 'Pressed'],
  'components/design/claim-tree.stories.tsx': ['Default', 'Phone'],
  'components/design/passage-linker.stories.tsx': ['Default', 'Error', 'Phone'],
  'components/ui/collapsible.stories.tsx': ['Default', 'Phone'],
}

const modules = import.meta.glob<Record<string, unknown>>('../components/**/*.stories.tsx', { eager: true })
const moduleFor = (rel: string) => {
  const key = Object.keys(modules).find((k) => k.endsWith(`/${rel}`))
  if (!key) throw new Error(`missing story file ${rel}`)
  return modules[key]
}

afterEach(() => cleanup())

// A composed story is a component that also carries its resolved args.
type ComposedStory = FC & { args: Record<string, unknown>; parameters?: { viewport?: { defaultViewport?: string } } }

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

describe('phone variants: a Phone story runs at the 390 px viewport', () => {
  for (const [rel, names] of Object.entries(EXPECTED)) {
    if (!names.includes('Phone')) continue
    it(`${rel} > Phone sets the phone390 viewport`, () => {
      expect(storyFor(rel, 'Phone').parameters?.viewport?.defaultViewport).toBe('phone390')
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
