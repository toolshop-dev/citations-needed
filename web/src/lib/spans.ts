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
 * comes from a position elsewhere on the page. Returns null when the selection is collapsed or when either end
 * lies outside a segment of root.
 */
export function passageRangeFromSelection(root: HTMLElement, selection: Selection | null): PassageRange | null {
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null
  const anchor = pointOffset(root, selection.anchorNode, selection.anchorOffset)
  const focus = pointOffset(root, selection.focusNode, selection.focusOffset)
  if (anchor === null || focus === null || anchor === focus) return null
  return { start: Math.min(anchor, focus), end: Math.max(anchor, focus) }
}

function pointOffset(root: HTMLElement, node: Node | null, offset: number): number | null {
  if (!node || !root.contains(node)) return null
  const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement
  const segment = element?.closest<HTMLElement>("[data-start]")
  if (!segment || !root.contains(segment)) return null
  const before = document.createRange()
  before.setStart(segment, 0)
  before.setEnd(node, offset)
  return Number(segment.dataset.start) + before.toString().length
}
