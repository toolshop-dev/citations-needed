import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// Colour literals that bypass the parchment theme.
const COLOUR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/i

export function findColourLiterals(text: string): string[] {
  return text.split('\n').flatMap((line, i) => {
    const hit = line.match(COLOUR_LITERAL)
    return hit ? [`line ${i + 1}: ${hit[0]}`] : []
  })
}

const WEB = `${process.cwd()}/`

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })
}

// Files in scope: everything under .storybook/, every *.stories.tsx under src/,
// every .tsx file under src/components/design/, and every .tsx file under src/components/auth/.
const scannedFiles = () => [
  ...walk(`${WEB}.storybook`),
  ...walk(`${WEB}src`).filter((f) => f.endsWith('.stories.tsx')),
  ...walk(`${WEB}src/components/design`).filter((f) => f.endsWith('.tsx')),
  ...walk(`${WEB}src/components/auth`).filter((f) => f.endsWith('.tsx')),
].map((f) => path.relative(WEB, f))

describe('colour literal detector', () => {
  it('flags hex, rgb() and hsl() literals', () => {
    expect(findColourLiterals('color: #FFF')).toHaveLength(1)
    expect(findColourLiterals('background: #79462E')).toHaveLength(1)
    expect(findColourLiterals('x: rgb(0, 0, 0)')).toHaveLength(1)
    expect(findColourLiterals('x: rgba(0,0,0,.5)')).toHaveLength(1)
    expect(findColourLiterals('x: hsl(30 40% 50%)')).toHaveLength(1)
  })

  it('accepts theme tokens and class names', () => {
    expect(findColourLiterals('className="bg-card text-parchment-accent"')).toEqual([])
    expect(findColourLiterals('style={{ background: "var(--parchment-accent)" }}')).toEqual([])
  })
})

describe('criterion 6: no hard-coded colours in stories or .storybook', () => {
  it('scans the expected story and config files', () => {
    const files = scannedFiles()
    expect(files).toContain('.storybook/main.ts')
    expect(files).toContain('.storybook/preview.tsx')
    expect(files.filter((f) => f.endsWith('.stories.tsx')).length).toBeGreaterThanOrEqual(12)
  })

  it('finds no colour literals', () => {
    const violations = scannedFiles().flatMap((rel) =>
      findColourLiterals(readFileSync(`${WEB}${rel}`, 'utf8')).map((v) => `${rel} ${v}`),
    )
    expect(violations).toEqual([])
  })
})

describe('criterion 7: auth components and stories use theme tokens only', () => {
  it('scans every .tsx file under src/components/auth/', () => {
    const files = scannedFiles()
    expect(files).toContain('src/components/auth/auth-shell.tsx')
    expect(files).toContain('src/components/auth/sign-in.stories.tsx')
  })

  it('finds no colour literals in src/components/auth/', () => {
    const violations = scannedFiles()
      .filter((rel) => rel.startsWith('src/components/auth/'))
      .flatMap((rel) => findColourLiterals(readFileSync(`${WEB}${rel}`, 'utf8')).map((v) => `${rel} ${v}`))
    expect(violations).toEqual([])
  })
})

describe('criterion 19: design components are scanned for colour literals', () => {
  const NEW_COMPONENTS = [
    'src/components/design/reading-pane.tsx',
    'src/components/design/reading-toolbar.tsx',
    'src/components/design/catalogue-hint.tsx',
    'src/components/design/reading-result.tsx',
    'src/components/design/fallback-search-list.tsx',
  ]

  it('scans every .tsx file under src/components/design/, not only stories', () => {
    const files = scannedFiles()
    for (const rel of NEW_COMPONENTS) expect(files).toContain(rel)
  })

  it('finds no colour literals in the new components or stories', () => {
    const violations = NEW_COMPONENTS.flatMap((rel) =>
      findColourLiterals(readFileSync(`${WEB}${rel}`, 'utf8')).map((v) => `${rel} ${v}`),
    )
    expect(violations).toEqual([])
  })
})
