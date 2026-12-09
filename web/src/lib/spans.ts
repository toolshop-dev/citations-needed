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
