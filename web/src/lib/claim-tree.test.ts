import { describe, expect, it } from "vitest"
import { buildClaimList, findClaim } from "@/lib/claim-tree"
import type { ServerClaim } from "@/lib/api"

const row = (id: string, text: string, hasReading = false): ServerClaim => ({
  id,
  text,
  evidence: "source",
  note: "",
  recency: "either",
  hasReading,
})

describe("buildClaimList", () => {
  it("returns the rows as flat claims, in order, each once, with no sub-claim list", () => {
    const rows = [row("1", "Coffee improves focus."), row("2", "Caffeine blocks adenosine."), row("3", "Coffee is a drink.")]
    const { claims, savedIds } = buildClaimList(rows)
    expect(claims.map((c) => c.id)).toEqual(["1", "2", "3"])
    for (const c of claims) expect(c, "a claim has no subclaims field").not.toHaveProperty("subclaims")
    expect(savedIds).toEqual([])
  })

  it("lists the ids of the claims that already have a reading", () => {
    const rows = [row("1", "A"), row("2", "B", true)]
    expect(buildClaimList(rows).savedIds).toEqual(["2"])
  })

  it("maps the evidence and recency to the claim's labels", () => {
    const [claim] = buildClaimList([{ ...row("1", "A"), evidence: "logic_gap", recency: "recent" }]).claims
    expect(claim).toMatchObject({ evidence: "logic-gap", recency: "recent" })
  })
})

describe("findClaim", () => {
  it("finds a claim in the flat list by id, and returns undefined when absent", () => {
    const { claims } = buildClaimList([row("1", "A"), row("2", "B")])
    expect(findClaim(claims, "2")?.text).toBe("B")
    expect(findClaim(claims, "9")).toBeUndefined()
  })
})
