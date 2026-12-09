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

  it('only changes new *.stories.tsx and test files under web/src/', () => {
    // Tracked changes since the base commit, plus new files not yet added.
    const run = (cmd: string) => execSync(cmd, { cwd: REPO, encoding: 'utf8' }).split('\n').filter(Boolean)
    const changed = [
      ...run(`git diff --name-only ${BASE_COMMIT} -- web/src`),
      ...run('git ls-files --others --exclude-standard -- web/src'),
    ]
    // Issue #9 adds design components and lib files and edits DesignSystemPage (criterion 11).
    const issue9 = new Set([
      'web/src/components/ui/collapsible.tsx',
      'web/src/lib/argument.ts',
      'web/src/lib/claims.ts',
      'web/src/pages/DesignSystemPage.tsx',
      'web/src/components/design/argument-list-row.tsx',
      'web/src/components/design/argument-composer.tsx',
      'web/src/components/design/source-argument-card.tsx',
      'web/src/components/design/claim-row.tsx',
      'web/src/components/design/claim-row-state.ts',
      'web/src/components/design/claim-tree.tsx',
      'web/src/components/design/evidence-badge.tsx',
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
    const forbidden = changed.filter((f) => !allowed.test(f) && !isAllowed(f) && !issue9.has(f) && !issue11.has(f))
    expect(forbidden).toEqual([])
  })

  it('keeps main.tsx byte-identical to the #12 merge and DesignSystemPage.tsx to the #15 merge', () => {
    const pins: [string, string][] = [
      ['web/src/main.tsx', PRE_11_COMMIT],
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

  it('allows each of the five new design component files', () => {
    for (const f of NEW_DESIGN_COMPONENTS) expect(isAllowed(f)).toBe(true)
  })
})
