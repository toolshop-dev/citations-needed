import { describe, expect, it } from "vitest"
import { CLAIM_ROW_STATES, claimRowState } from "@/components/design/claim-row-state"

const base = { evidence: "source" as const, isSelected: false, isSearching: false }

describe("claimRowState", () => {
  it("has only the four states: searching, selected, unflagged and flagged", () => {
    expect([...CLAIM_ROW_STATES]).toEqual(["searching", "selected", "unflagged", "flagged"])
  })

  it("searching wins over everything", () => {
    expect(claimRowState({ ...base, isSearching: true, isSelected: true, evidence: "holds" })).toBe("searching")
  })

  it("selected wins over unflagged", () => {
    expect(claimRowState({ ...base, isSelected: true, evidence: "holds" })).toBe("selected")
  })

  it("holds as stated is unflagged", () => {
    expect(claimRowState({ ...base, evidence: "holds" })).toBe("unflagged")
  })

  it("any other claim that is neither searching nor selected is flagged", () => {
    expect(claimRowState(base)).toBe("flagged")
    expect(claimRowState({ ...base, evidence: "counter" })).toBe("flagged")
  })
})
