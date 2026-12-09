import { describe, expect, it } from "vitest"
import { highlightSegments, type ArgumentSpan } from "@/lib/spans"

const span = (id: number, start: number, end: number, status: "found" | "lost" = "found"): ArgumentSpan => ({
  id,
  start,
  end,
  quote: "",
  status,
  claims: [],
  bookmarks: [],
})

describe("highlightSegments", () => {
  it("cuts the text at each found span, and the segments join back to the text", () => {
    const segments = highlightSegments("abcdef", [span(1, 1, 3)])
    expect(segments).toEqual([
      { text: "a", spanIds: [] },
      { text: "bc", spanIds: [1] },
      { text: "def", spanIds: [] },
    ])
    expect(segments.map((s) => s.text).join("")).toBe("abcdef")
  })

  it("lists every span that covers a segment, so overlapping spans both show", () => {
    const segments = highlightSegments("abcdef", [span(1, 0, 4), span(2, 2, 6)])
    expect(segments).toEqual([
      { text: "ab", spanIds: [1] },
      { text: "cd", spanIds: [1, 2] },
      { text: "ef", spanIds: [2] },
    ])
  })

  it("does not highlight a lost span, and returns the whole text as one segment with no spans", () => {
    expect(highlightSegments("abcdef", [span(1, 1, 3, "lost")])).toEqual([{ text: "abcdef", spanIds: [] }])
    expect(highlightSegments("abc", [])).toEqual([{ text: "abc", spanIds: [] }])
  })

  it("treats offsets as UTF-16 positions, as String.slice does", () => {
    const text = "a😀b"
    const segments = highlightSegments(text, [span(1, 1, 3)])
    expect(segments).toEqual([
      { text: "a", spanIds: [] },
      { text: "😀", spanIds: [1] },
      { text: "b", spanIds: [] },
    ])
  })
})
