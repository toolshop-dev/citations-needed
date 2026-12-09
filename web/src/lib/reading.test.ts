import { describe, expect, it } from "vitest"
import { resultsFrom } from "@/lib/reading"
import type { Candidate, ReadingRun } from "@/lib/api"

const item = (url: string): Candidate => ({
  id: "k1", type: "article", title: "Caffeine and attention", authors: "", year: "2024", venue: "", citations: null,
  abstract: "", url, doi: "", accessLabel: "publisher", openalexId: "W1",
})

const run = (url: string): ReadingRun => ({
  runId: 1, queries: [], candidates: [], fallbackSearches: [], selected: [{ item: item(url), why: "x" }],
})

describe("resultsFrom links", () => {
  it("gives no href for a javascript: result URL", () => {
    const [result] = resultsFrom(run("javascript:alert(1)"), () => false)
    expect(result.href).toBeUndefined()
  })

  it("keeps an https result URL", () => {
    const [result] = resultsFrom(run("https://example.org/W1"), () => false)
    expect(result.href).toBe("https://example.org/W1")
  })
})
