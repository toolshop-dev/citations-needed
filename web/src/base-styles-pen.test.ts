import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const here = dirname(fileURLToPath(import.meta.url))
const read = (path: string) => readFileSync(join(here, path), 'utf8')
const css = read('index.css')

describe('pen: typography and base styles', () => {
  it.each(['../index.html', '../.storybook/preview.tsx'])('%s loads every weight the pen draws', (path) => {
    expect(read(path)).toContain('Inter:wght@400;500;600;700&')
    expect(read(path)).toContain('Source+Serif+4:opsz,wght@8..60,400;8..60,500;8..60,600&')
  })

  it('leaves the serif to each heading, not to every h1-h3', () => {
    expect(css).not.toMatch(/h[1-3]\s*[,{]/)
  })

  it('sets the body line height', () => {
    expect(css).toMatch(/body\s*\{[^}]*leading-\[1\.46\]/)
  })

  it('applies dark: styles under a .dark class only, not the OS setting', () => {
    expect(css).toContain('@custom-variant dark (&:is(.dark *));')
  })
})
