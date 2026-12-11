import { readdirSync, readFileSync } from 'node:fs'
import type { FC } from 'react'
import { cleanup, render } from '@testing-library/react'
import { composeStories, setProjectAnnotations } from '@storybook/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as previewModule from '../../.storybook/preview'

setProjectAnnotations([previewModule.default])

// Stories for issue #11 (criteria 15 and 16), same shape as stories.test.tsx.
const EXPECTED: Record<string, string[]> = {
  'components/ui/dropdown-menu.stories.tsx': ['Default', 'Phone'],
  'components/design/app-header.stories.tsx': ['Desktop', 'Phone', 'PhoneMenuOpen'],
  'components/design/collapsible-section.stories.tsx': ['Closed', 'Open', 'Phone'],
  'components/design/abstract-disclosure.stories.tsx': ['Collapsed', 'Expanded', 'NoAbstract', 'Phone'],
  'components/design/bookmark-notes.stories.tsx': ['WithNotes', 'Empty', 'Phone', 'Hover', 'FocusVisible', 'Pressed'],
  'components/design/bookmark-filters.stories.tsx': ['Default', 'Filtered', 'Phone'],
  'components/design/bookmark-row.stories.tsx': ['Default', 'Selected', 'Phone'],
  'components/design/provenance-disclosure.stories.tsx': ['Closed', 'Open', 'Phone'],
  'components/design/provenance-cross-references.stories.tsx': ['Default', 'NoOtherBookmarks', 'Phone'],
  'components/design/bookmark-detail.stories.tsx': ['Default', 'NoAbstract', 'Phone'],
  'components/design/bookmarks-view.stories.tsx': ['Split', 'StackList', 'StackDetail', 'NoBookmarks', 'NoMatches', 'Phone'],
  'components/design/settings-stage-row.stories.tsx': ['Desktop', 'Phone'],
}

const modules = import.meta.glob<Record<string, unknown>>('../components/**/*.stories.tsx', { eager: true })
const moduleFor = (rel: string) => {
  const key = Object.keys(modules).find((k) => k.endsWith(`/${rel}`))
  if (!key) throw new Error(`missing story file ${rel}`)
  return modules[key]
}

afterEach(() => cleanup())

type ComposedStory = FC & { args: Record<string, unknown> }
function storyFor(rel: string, name: string): ComposedStory {
  const composed = composeStories(moduleFor(rel) as Parameters<typeof composeStories>[0]) as unknown as Record<string, ComposedStory>
  return composed[name]
}

describe('criterion 15: stories exist for issue #11 with one export per state', () => {
  for (const [rel, names] of Object.entries(EXPECTED)) {
    it(`${rel} exports ${names.join(', ')}`, () => {
      const exported = Object.keys(moduleFor(rel)).filter((k) => k !== 'default').sort()
      expect(exported).toEqual([...names].sort())
    })
    it(`${rel} stories all take args`, () => {
      for (const name of names) {
        expect(Object.keys(storyFor(rel, name).args).length).toBeGreaterThan(0)
      }
    })
  }
})

describe('criterion 16: every issue #11 story mounts without throwing or console errors', () => {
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

// criterion 17: no colour literals in new files (same pattern as no-hardcoded-colours.test.ts)
const COLOUR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/i
const WEB = `${process.cwd()}/`
const scanned = () => {
  const design = readdirSync(`${WEB}src/components/design`)
    .filter((f) => f.endsWith('.tsx'))
    .map((f) => `src/components/design/${f}`)
  return [...design, 'src/components/ui/dropdown-menu.tsx']
}

describe('criterion 17: no colour literals in new #11 files', () => {
  it('scans the design components and dropdown menu', () => {
    expect(scanned()).toContain('src/components/design/bookmarks-view.tsx')
    expect(scanned()).toContain('src/components/ui/dropdown-menu.tsx')
  })
  it('finds no hex, rgb( or hsl( in them', () => {
    const hits = scanned().flatMap((rel) =>
      readFileSync(`${WEB}${rel}`, 'utf8')
        .split('\n')
        .flatMap((line, i) => (COLOUR_LITERAL.test(line) ? [`${rel}:${i + 1}`] : [])),
    )
    expect(hits).toEqual([])
  })
})
