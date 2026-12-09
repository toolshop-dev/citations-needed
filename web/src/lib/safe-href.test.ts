import { describe, expect, it } from "vitest"
import { safeHref } from "@/lib/safe-href"

describe("safeHref", () => {
  it("returns http and https URLs unchanged", () => {
    expect(safeHref("https://example.org/W1")).toBe("https://example.org/W1")
    expect(safeHref("http://example.org/W1")).toBe("http://example.org/W1")
  })

  it("returns undefined for a javascript: URL", () => {
    expect(safeHref("javascript:alert(1)")).toBeUndefined()
  })

  it("returns undefined for other schemes, relative paths, empty and unparseable values", () => {
    expect(safeHref("data:text/html,hi")).toBeUndefined()
    expect(safeHref("/relative")).toBeUndefined()
    expect(safeHref("")).toBeUndefined()
    expect(safeHref(null)).toBeUndefined()
    expect(safeHref("not a url")).toBeUndefined()
  })
})
