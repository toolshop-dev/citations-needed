import { afterEach, describe, expect, it } from "vitest"
import { highlightSegments, passageRangeFromSelection, type ArgumentSpan } from "@/lib/spans"
import { clearSelection, selectText } from "@/test/selection"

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

describe("passageRangeFromSelection", () => {
  // The card renders each segment as an element with data-start; these build the same markup.
  function passage(): HTMLElement {
    const root = document.createElement("p")
    root.innerHTML = '<span data-start="0">ab\u{1F600}</span><mark data-start="4">cd</mark><span data-start="6"> ef</span>'
    document.body.appendChild(root)
    return root
  }

  afterEach(() => {
    clearSelection()
    document.body.innerHTML = ""
  })

  it("returns the UTF-16 start and end of a selection in one segment", () => {
    const root = passage()
    selectText(root.querySelector("mark")!.firstChild!, 0, 2)
    expect(passageRangeFromSelection(root, window.getSelection())).toEqual({ start: 4, end: 6 })
  })

  it("counts an emoji as two UTF-16 units when the selection starts after it", () => {
    const root = passage()
    const cd = root.querySelector("mark")!.firstChild!
    selectText(cd, 1, 2)
    expect(passageRangeFromSelection(root, window.getSelection())).toEqual({ start: 5, end: 6 })
  })

  it("spans several segments, from the first anchor to the last focus", () => {
    const root = passage()
    const range = document.createRange()
    range.setStart(root.querySelector("span")!.firstChild!, 2)
    range.setEnd(root.querySelector("mark")!.firstChild!, 2)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    expect(passageRangeFromSelection(root, selection)).toEqual({ start: 2, end: 6 })
  })

  it("returns null for a collapsed selection, and for a selection outside the root", () => {
    const root = passage()
    const outside = document.createElement("div")
    outside.textContent = "elsewhere"
    document.body.appendChild(outside)
    selectText(root.querySelector("mark")!.firstChild!, 1, 1)
    expect(passageRangeFromSelection(root, window.getSelection())).toBeNull()
    selectText(outside.firstChild!, 0, 4)
    expect(passageRangeFromSelection(root, window.getSelection())).toBeNull()
    expect(passageRangeFromSelection(root, null)).toBeNull()
  })

  // The card's paragraph holds its segments, and has no data-start of its own once it renders them.
  function segmented(): HTMLElement {
    const root = document.createElement("p")
    root.innerHTML = '<span data-start="0">Coffee </span><mark data-start="7">improves</mark><span data-start="15"> focus.</span>'
    document.body.appendChild(root)
    return root
  }

  it("reads a selection that ends on the paragraph itself, at a child index, as the offset of that segment", () => {
    const root = segmented()
    const range = document.createRange()
    range.setStart(root.querySelector("span")!.firstChild!, 0)
    range.setEnd(root, 2)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    expect(passageRangeFromSelection(root, selection)).toEqual({ start: 0, end: 15 })
  })

  it("returns null for a selection that lies wholly outside the paragraph", () => {
    const root = segmented()
    const before = document.createElement("div")
    before.textContent = "above"
    const after = document.createElement("div")
    after.textContent = "below"
    document.body.insertBefore(before, root)
    document.body.appendChild(after)
    selectText(before.firstChild!, 0, 3)
    const range = document.createRange()
    range.setStart(before.firstChild!, 1)
    range.setEnd(after.firstChild!, 2)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    expect(passageRangeFromSelection(root, selection)).toBeNull()
  })

  it("returns null when the anchor is outside the paragraph, even if the focus is inside", () => {
    const root = segmented()
    const above = document.createElement("div")
    above.textContent = "above"
    document.body.insertBefore(above, root)
    const range = document.createRange()
    range.setStart(above.firstChild!, 2)
    range.setEnd(root.querySelector("mark")!.firstChild!, 2)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    expect(passageRangeFromSelection(root, selection)).toBeNull()
  })

  it("returns null when the focus is outside the paragraph, even if the anchor is inside", () => {
    const root = segmented()
    const below = document.createElement("div")
    below.textContent = "below"
    document.body.appendChild(below)
    const range = document.createRange()
    range.setStart(root.querySelector("span")!.firstChild!, 2)
    range.setEnd(below.firstChild!, 3)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    expect(passageRangeFromSelection(root, selection)).toBeNull()
  })
})
