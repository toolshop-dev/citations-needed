import { describe, expect, it } from "vitest"
import { claimRowState } from "@/components/design/claim-row-state"

const base = { depth: 0, evidence: "source" as const, hasSubclaims: false, isSelected: false, isSearching: false }

describe("criterion 6: claimRowState precedence", () => {
  it("searching wins over everything", () => {
    expect(claimRowState({ ...base, isSearching: true, isSelected: true, evidence: "holds" })).toBe("searching")
  })

  it("selected wins over unflagged, nested and parent", () => {
    expect(claimRowState({ ...base, isSelected: true, evidence: "holds", depth: 1, hasSubclaims: true })).toBe("selected")
  })

  it("holds as stated is unflagged", () => {
    expect(claimRowState({ ...base, evidence: "holds", depth: 1, hasSubclaims: true })).toBe("unflagged")
  })

  it("nested with subclaims is nested-counter", () => {
    expect(claimRowState({ ...base, depth: 1, hasSubclaims: true })).toBe("nested-counter")
  })

  it("nested without subclaims is nested", () => {
    expect(claimRowState({ ...base, depth: 2 })).toBe("nested")
  })

  it("top level with subclaims is parent", () => {
    expect(claimRowState({ ...base, depth: 0, hasSubclaims: true })).toBe("parent")
  })

  it("top level leaf that is flagged is flagged", () => {
    expect(claimRowState(base)).toBe("flagged")
  })
})
