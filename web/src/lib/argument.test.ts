import { describe, expect, it } from "vitest"
import { firstLine } from "@/lib/argument"

describe("criterion 1: firstLine", () => {
  it("returns the first non-blank line, trimmed", () => {
    expect(firstLine("\n\n   Hello world  \nSecond line")).toBe("Hello world")
  })

  it("returns Untitled argument for blank text", () => {
    expect(firstLine("")).toBe("Untitled argument")
    expect(firstLine("   \n\t\n")).toBe("Untitled argument")
  })
})
