import { readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

// The app's headings use font-heading (Source Serif 4); font-serif is the browser default serif and must not appear in source.
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })
}

describe("no font-serif in web/src source", () => {
  it("no non-test source file uses font-serif", () => {
    const hits = walk(`${process.cwd()}/src`)
      .filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.(ts|tsx)$/.test(f))
      .filter((f) => readFileSync(f, "utf8").includes("font-serif"))
      .map((f) => path.relative(process.cwd(), f))
    expect(hits).toEqual([])
  })
})
