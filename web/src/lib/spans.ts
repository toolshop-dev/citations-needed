// A passage of the argument's text that a claim or bookmark rests on. Offsets are UTF-16 positions, as String.slice reads them.
export type ArgumentSpan = {
  id: number
  start: number
  end: number
  quote: string
  status: "found" | "lost"
  claims: { id: number; text: string }[]
  bookmarks: { id: number; title: string }[]
}

// A range of the argument text, as UTF-16 offsets.
export type PassageRange = { start: number; end: number }

export type TextSegment = { text: string; spanIds: number[] }

/**
 * Cuts the text at every boundary of a found span, so each segment carries the ids of the spans covering it.
 * Lost spans are left out: their passage is no longer in the text. The segments join back to the text.
 */
export function highlightSegments(text: string, spans: ArgumentSpan[]): TextSegment[] {
  const found = spans.filter((s) => s.status === "found" && s.start < s.end)
  const cuts = new Set<number>([0, text.length])
  for (const s of found) {
    cuts.add(clamp(s.start, text.length))
    cuts.add(clamp(s.end, text.length))
  }
  const points = [...cuts].sort((a, b) => a - b)
  const segments: TextSegment[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const from = points[i]
    const to = points[i + 1]
    if (from === to) continue
    const spanIds = found.filter((s) => s.start <= from && to <= s.end).map((s) => s.id)
    segments.push({ text: text.slice(from, to), spanIds })
  }
  return segments.length > 0 ? segments : [{ text, spanIds: [] }]
}

function clamp(offset: number, length: number): number {
  return Math.min(Math.max(offset, 0), length)
}

/**
 * The UTF-16 range the user selected in the argument text, read from the segments of root that carry data-start.
 * A point's offset is its segment's data-start plus the text before the point inside that segment, so no offset
 * comes from a position elsewhere on the page. A point on the paragraph itself, between its segments, is read from
 * the segment at its child index. An end outside the paragraph counts as the nearest text edge, but only when the
 * other end is inside it. Returns null when the selection is collapsed, when both ends lie outside the paragraph,
 * or when an end inside cannot be read.
 */
export function passageRangeFromSelection(root: HTMLElement, selection: Selection | null): PassageRange | null {
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection
  if (!anchorNode || !focusNode) return null
  const inside = document.createRange()
  inside.selectNodeContents(root)
  const anchorIn = inside.comparePoint(anchorNode, anchorOffset) === 0
  const focusIn = inside.comparePoint(focusNode, focusOffset) === 0
  if (!anchorIn && !focusIn) return null
  const anchor = anchorIn ? pointOffset(root, anchorNode, anchorOffset) : edgeOffset(root, inside, anchorNode, anchorOffset)
  const focus = focusIn ? pointOffset(root, focusNode, focusOffset) : edgeOffset(root, inside, focusNode, focusOffset)
  if (anchor === null || focus === null || anchor === focus) return null
  return { start: Math.min(anchor, focus), end: Math.max(anchor, focus) }
}

// The text edge a point outside the paragraph stands for: the start when the point comes before it, else the end.
function edgeOffset(root: HTMLElement, inside: Range, node: Node, offset: number): number {
  return inside.comparePoint(node, offset) < 0 ? 0 : (root.textContent ?? "").length
}

// The offset of a point inside the paragraph. Only the paragraph's own point (a child index) differs from a point in a segment.
function pointOffset(root: HTMLElement, node: Node, offset: number): number | null {
  if (node === root && !root.hasAttribute("data-start")) return paragraphOffset(root, offset)
  const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement
  const segment = element?.closest<HTMLElement>("[data-start]")
  if (!segment || !root.contains(segment)) return null
  const before = document.createRange()
  before.setStart(segment, 0)
  before.setEnd(node, offset)
  return Number(segment.dataset.start) + before.toString().length
}

// A point on the paragraph at child index i sits at the start of the segment at i. Past the last segment, it sits at
// the end of the last one.
function paragraphOffset(root: HTMLElement, index: number): number | null {
  const children = Array.from(root.childNodes)
  const child = children[index]
  if (child) return segmentStart(child)
  const last = children[children.length - 1]
  if (!last) return null
  const start = segmentStart(last)
  return start === null ? null : start + (last.textContent ?? "").length
}

function segmentStart(node: Node): number | null {
  const start = node instanceof HTMLElement ? node.dataset.start : undefined
  return start === undefined ? null : Number(start)
}
