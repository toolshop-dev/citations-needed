import { execSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// Tests run from web/ (npm test and npx vitest in web/).
const WEB = `${process.cwd()}/`
const REPO = `${path.resolve(WEB, '..')}/`
// Last commit before the Storybook work (the branch's scaffold commit).
const BASE_COMMIT = 'fae34ef'
// The #12 merge. #11 adds components on purpose, so the #12 rule is checked for
// the #12 range only. main.tsx is pinned to this commit.
const PRE_11_COMMIT = '5086e81'
// The #15 merge. DesignSystemPage.tsx gained #15's content, so it is pinned to that state.
const DESIGN_SYSTEM_PAGE_COMMIT = '9c46929'

const read = (rel: string) => readFileSync(`${WEB}${rel}`, 'utf8')

// Files under web/src/ that a change may touch. Stories and tests are always allowed.
// The design components are imported by the app runtime (DesignSystemPage), so only
// the five new component files of #10 are listed; existing primitives are not.
const NEW_DESIGN_COMPONENTS = [
  'reading-pane.tsx',
  'reading-toolbar.tsx',
  'catalogue-hint.tsx',
  'reading-result.tsx',
  'fallback-search-list.tsx',
].map((f) => `web/src/components/design/${f}`)
const isAllowed = (file: string) =>
  /\.stories\.tsx$|\.test\.tsx?$|\/setup\.ts$/.test(file) || NEW_DESIGN_COMPONENTS.includes(file)
// Issue #5's lib files: exactly the non-test files that `git diff --name-only 18b828d..HEAD -- web/src/lib`
// lists (format.ts is an existing file the branch changes). Any other lib file is not allowed.
const ISSUE5_LIB = ['api', 'claim-tree', 'format', 'reading', 'request', 'router', 'safe-href', 'use-bookmarks'].map(
  (n) => `web/src/lib/${n}.ts`,
)
// Issue #5 adds the app shell and its pages, and makes main.tsx render App.
const ISSUE5_FILES = /^web\/src\/(App\.tsx|main\.tsx|pages\/(ArgumentsPage|NewArgumentPage|ArgumentPage|BookmarksPage)\.tsx|test\/(api-fixtures|fake-api)\.ts)$/
const isIssue5 = (file: string) => ISSUE5_FILES.test(file) || ISSUE5_LIB.includes(file)

describe('criterion 1: package.json scripts', () => {
  const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> }

  it('has a storybook dev script on port 6006', () => {
    expect(pkg.scripts.storybook).toBe('storybook dev -p 6006')
  })

  it('has a build-storybook script', () => {
    expect(pkg.scripts['build-storybook']).toBe('storybook build')
  })

  it('has a vitest test script', () => {
    expect(pkg.scripts.test).toBe('vitest run')
  })
})

describe('criterion 2: .storybook config', () => {
  it('has main.ts using the react-vite framework and the a11y addon', () => {
    expect(existsSync(`${WEB}.storybook/main.ts`)).toBe(true)
    const main = read('.storybook/main.ts')
    expect(main).toContain('@storybook/react-vite')
    expect(main).toContain('@storybook/addon-a11y')
  })

  it('has preview.tsx that imports the theme, wraps in TooltipProvider and loads the fonts', () => {
    expect(existsSync(`${WEB}.storybook/preview.tsx`)).toBe(true)
    const preview = read('.storybook/preview.tsx')
    expect(preview).toContain("'../src/index.css'")
    expect(preview).toContain('TooltipProvider')
    expect(preview).toContain('@/components/ui/tooltip')
    expect(preview).toContain('Inter')
    expect(preview).toContain('Newsreader')
    expect(preview).toContain('fonts.googleapis.com')
  })

  it('suppresses the automatic /favicon.ico request with an empty icon link', () => {
    const preview = read('.storybook/preview.tsx')
    expect(preview).toContain("link.rel = 'icon'")
    expect(preview).toContain("link.href = 'data:,'")
  })
})

describe('criterion 8: README Storybook section', () => {
  const readme = read('README.md')

  it('has a Storybook heading', () => {
    expect(readme).toMatch(/^## Storybook$/m)
  })

  it('names both run commands', () => {
    expect(readme).toContain('npm run storybook')
    expect(readme).toContain('npm run build-storybook')
  })
})

describe('gitignore', () => {
  it('ignores storybook-static', () => {
    expect(read('.gitignore')).toMatch(/^storybook-static$/m)
  })
})

describe('criterion 7: app runtime files untouched', () => {
  // Issue #8 adds these design-system components and the evidence badge tokens in index.css.
  const allowed =
    /\.stories\.tsx$|\.test\.tsx?$|\/setup\.ts$|^web\/src\/components\/design\/(evidence-badge|search-progress|structuring-progress|argument-skeleton-row|feedback-message)(\.stories)?\.tsx$|^web\/src\/index\.css$/

  it('guard rejects an existing runtime component under design/', () => {
    expect(allowed.test('web/src/components/design/submit-button.tsx')).toBe(false)
  })

  it('guard accepts each file this change adds', () => {
    for (const f of [
      'web/src/components/design/evidence-badge.tsx',
      'web/src/components/design/search-progress.tsx',
      'web/src/components/design/structuring-progress.tsx',
      'web/src/components/design/argument-skeleton-row.tsx',
      'web/src/components/design/feedback-message.tsx',
      'web/src/components/design/evidence-badge.stories.tsx',
      'web/src/components/design/search-progress.stories.tsx',
      'web/src/components/design/structuring-progress.stories.tsx',
      'web/src/components/design/argument-skeleton-row.stories.tsx',
      'web/src/components/design/feedback-message.stories.tsx',
      'web/src/components/design/feedback-states.test.tsx',
      'web/src/stories/evidence-tokens.test.tsx',
      'web/src/index.css',
    ]) {
      expect(allowed.test(f), f).toBe(true)
    }
  })

  it('only changes new *.stories.tsx and test files under web/src/ in the #12 range', () => {
    // Files changed by #12 (base commit to the #12 merge).
    const run = (cmd: string) => execSync(cmd, { cwd: REPO, encoding: 'utf8' }).split('\n').filter(Boolean)
    const changed = run(`git diff --name-only ${BASE_COMMIT} ${PRE_11_COMMIT} -- web/src`)
    const forbidden = changed.filter((f) => !isAllowed(f))
    expect(forbidden).toEqual([])
  })

  it('only changes new *.stories.tsx and test files under web/src/ on this branch (vs origin/main)', () => {
    // The branch's own delta against origin/main: committed changes since the merge base,
    // tracked edits not yet committed, and new files not yet added. Main's changes
    // (#8, #10, #14, #15, #16) are not checked here.
    const run = (cmd: string) => execSync(cmd, { cwd: REPO, encoding: 'utf8' }).split('\n').filter(Boolean)
    const changed = [
      ...run('git diff --name-only origin/main...HEAD -- web/src'),
      ...run('git diff --name-only HEAD -- web/src'),
      ...run('git ls-files --others --exclude-standard -- web/src'),
    ]
    // Issue #34 adds the work view and the links into it, and the claim-row id and focus used by the argument page.
    const issue34 = new Set([
      'web/src/App.tsx',
      'web/src/lib/api.ts',
      'web/src/lib/router.ts',
      'web/src/components/design/claim-row.tsx',
      'web/src/components/design/claim-tree.tsx',
      'web/src/pages/ArgumentPage.tsx',
      'web/src/pages/BookmarksPage.tsx',
      'web/src/pages/WorkPage.tsx',
    ])
    // Issue #11 adds the navigation, bookmark, provenance and settings components.
    const issue11 = new Set([
      'web/src/components/ui/dropdown-menu.tsx',
      'web/src/components/design/app-header.tsx',
      'web/src/components/design/collapsible-section.tsx',
      'web/src/components/design/abstract-disclosure.tsx',
      'web/src/components/design/bookmark-notes.tsx',
      'web/src/components/design/bookmark-filters.tsx',
      'web/src/components/design/bookmark-row.tsx',
      'web/src/components/design/provenance-disclosure.tsx',
      'web/src/components/design/provenance-cross-references.tsx',
      'web/src/components/design/bookmark-detail.tsx',
      'web/src/components/design/bookmarks-view.tsx',
      'web/src/components/design/settings-stage-row.tsx',
      'web/src/types/bookmarks.ts',
      'web/src/test/bookmark-fixture.ts',
    ])
    // Issue #32 adds the settings page, the phone-width hook and the bookmark view adapter (DESIGN_SPEC sections 4, 5.8, 5.10, 8).
    const issue32 = new Set([
      'web/src/pages/SettingsPage.tsx',
      'web/src/lib/use-media-query.ts',
      'web/src/lib/bookmark-view.ts',
    ])
    const forbidden = changed.filter((f) => !isAllowed(f) && !issue11.has(f) && !issue34.has(f) && !isIssue5(f) && !issue32.has(f))
    expect(forbidden).toEqual([])
  })

  it('keeps main.tsx to importing App and rendering it, and nothing else', () => {
    // The alias form (@/App) is what main.tsx uses today; './App' is accepted too.
    const src = read('src/main.tsx')
    expect(src).toMatch(/import \{ App \} from ['"](\.\/App|@\/App)['"]/)
    expect(src).toMatch(/<App \/>/)
  })

  it('keeps DesignSystemPage.tsx to the #15 merge', () => {
    // main.tsx is no longer pinned: issue #5 changes it to render the app shell.
    const pins: [string, string][] = [
      ['web/src/pages/DesignSystemPage.tsx', DESIGN_SYSTEM_PAGE_COMMIT],
    ]
    for (const [f, commit] of pins) {
      const base = execSync(`git show ${commit}:${f}`, { cwd: REPO, encoding: 'utf8' })
      expect(readFileSync(`${REPO}${f}`, 'utf8')).toBe(base)
    }
  })
})

describe('app-files guard allowlist', () => {
  it('flags an edit to an existing design primitive that the app imports', () => {
    expect(isAllowed('web/src/components/design/bookmark-toggle.tsx')).toBe(false)
  })

  it('accepts only the issue-5 lib files, not any lib file', () => {
    expect(isIssue5('web/src/lib/reading.ts')).toBe(true)
    expect(isIssue5('web/src/lib/other.ts')).toBe(false)
  })

  it('allows each of the five new design component files', () => {
    for (const f of NEW_DESIGN_COMPONENTS) expect(isAllowed(f)).toBe(true)
  })
})
