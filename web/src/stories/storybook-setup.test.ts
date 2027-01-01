import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Tests run from web/ (npm test and npx vitest in web/).
const WEB = `${process.cwd()}/`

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
const ISSUE5_FILES = /^web\/src\/(App\.tsx|main\.tsx|pages\/(ArgumentsPage|AllArgumentsPage|ArgumentPage|BookmarksPage)\.tsx|test\/(api-fixtures|fake-api)\.ts)$/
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
    expect(preview).toContain('Source+Serif+4:opsz,wght@8..60,400;8..60,500;8..60,600')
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
