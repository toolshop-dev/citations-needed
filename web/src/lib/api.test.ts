import { afterEach, describe, expect, it, vi } from "vitest"
import { structureArgument } from "@/lib/api"
import { json, stubApi } from "@/test/fake-api"

afterEach(() => vi.unstubAllGlobals())

const CLAIM = { id: "1", text: "Coffee improves focus.", evidence: "source", note: "", recency: "either" }

describe("structureArgument (B1)", () => {
  it("requests the structure route with ?bypassCache=true when the cache is bypassed, and returns the claims and the stage source", async () => {
    const fetchMock = stubApi({
      "POST /api/arguments/:id/structure": () => json({ claims: [CLAIM], stage: { cached: false, calledAt: "2026-12-08T10:00:00.000Z" } }),
    })

    const result = await structureArgument("7", { bypassCache: true })

    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/arguments/7/structure?bypassCache=true")
    expect(result.claims).toEqual([CLAIM])
    expect(result.stage).toEqual({ cached: false, calledAt: "2026-12-08T10:00:00.000Z" })
  })

  it("requests the plain structure route when the cache is not bypassed", async () => {
    const fetchMock = stubApi({
      "POST /api/arguments/:id/structure": () => json({ claims: [], stage: { cached: true, calledAt: "2026-12-08T10:00:00.000Z" } }),
    })

    await structureArgument("7")

    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/arguments/7/structure")
  })
})
