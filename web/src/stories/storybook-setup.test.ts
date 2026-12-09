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
// the #12 range only. main.tsx is checked against this commit.
const PRE_11_COMMIT = '5086e81'
// The #15 merge (9c46929), the last state the #11 branch accepts for DesignSystemPage.tsx.
const DESIGN_SYSTEM_PAGE_COMMIT = '9c46929'

const read = (rel: string) => readFileSync(`${WEB}${rel}`, 'utf8')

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
  it('only changes new *.stories.tsx and test files under web/src/ in the #12 range', () => {
    // Files changed by #12 (base commit to the #12 merge).
    const run = (cmd: string) => execSync(cmd, { cwd: REPO, encoding: 'utf8' }).split('\n').filter(Boolean)
    const changed = run(`git diff --name-only ${BASE_COMMIT} ${PRE_11_COMMIT} -- web/src`)
    const allowed = /\.stories\.tsx$|\.test\.tsx?$|\/setup\.ts$/
    const forbidden = changed.filter((f) => !allowed.test(f))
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
