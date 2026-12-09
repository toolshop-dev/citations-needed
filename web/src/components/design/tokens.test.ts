import { readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

// Criterion 10: no colour literal in the new component, lib and story files.
const COLOUR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/i

const WEB = `${process.cwd()}/`

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })
}

const scannedFiles = () =>
  [
    ...walk(`${WEB}src/components/design`),
    `${WEB}src/lib/argument.ts`,
    `${WEB}src/lib/claims.ts`,
    `${WEB}src/components/ui/collapsible.tsx`,
  ].map((f) => path.relative(WEB, f))

describe("criterion 10: no colour literals in the design components", () => {
  it("scans the new component, lib and collapsible files", () => {
    const files = scannedFiles()
    expect(files).toContain("src/components/design/claim-tree.tsx")
    expect(files).toContain("src/components/design/claim-row.tsx")
    expect(files).toContain("src/lib/argument.ts")
    expect(files).toContain("src/components/ui/collapsible.tsx")
  })

  it("finds no hex, rgb or hsl colour literal", () => {
    const violations = scannedFiles().flatMap((rel) =>
      readFileSync(`${WEB}${rel}`, "utf8")
        .split("\n")
        .flatMap((line, i) => {
          const hit = line.match(COLOUR_LITERAL)
          return hit ? [`${rel} line ${i + 1}: ${hit[0]}`] : []
        }),
    )
    expect(violations).toEqual([])
  })
})
