import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { type ArgumentSpan, highlightSegments, passageRangeFromSelection } from "@/lib/spans"
import { cn } from "@/lib/utils"

export type SourceArgumentCardProps = {
  text: string
  // The passages linked to claims or bookmarks. Found ones are highlighted in the text; each is listed with what rests on it.
  spans?: ArgumentSpan[]
  structuring?: boolean
  // Starting state of the full-text toggle. The user can change it.
  defaultExpanded?: boolean
  // Called with the passage the user selected in the text: its UTF-16 range and the text it covers.
  onPassageSelected?: (passage: { start: number; end: number; quote: string }) => void
  className?: string
}

// The argument as the user wrote it. Read-only: no editable control is rendered.
export function SourceArgumentCard({
  text,
  spans = [],
  structuring = false,
  defaultExpanded = false,
  onPassageSelected,
  className,
}: SourceArgumentCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded)
  const textRef = useRef<HTMLParagraphElement>(null)
  const segments = spans.length > 0 ? highlightSegments(text, spans) : null
  // Each segment says where it starts in the text, so a selection's offsets can be read from the page.
  const starts = segments ? segmentStarts(segments.map((segment) => segment.text)) : []

  // A selection whose start and end both lie in the text is the passage the user chose. If either end lies outside the text, no passage is read.
  const readSelection = () => {
    if (!onPassageSelected || !textRef.current) return
    const range = passageRangeFromSelection(textRef.current, window.getSelection())
    if (range) onPassageSelected({ ...range, quote: text.slice(range.start, range.end) })
  }
  return (
    <div
      data-slot="source-argument-card"
      className={cn("flex flex-col gap-[11px] rounded-[var(--radius)] border border-parchment-rule bg-parchment-sheet p-[18px]", className)}
    >
      <span className="block text-[11px] font-bold uppercase tracking-wide text-parchment-accent">SOURCE ARGUMENT</span>
      <p
        ref={textRef}
        // The plain text is the paragraph's own text, so its start is the paragraph's.
        data-start={segments ? undefined : 0}
        onMouseUp={readSelection}
        onKeyUp={readSelection}
        className={cn(
          "font-heading text-[15px] leading-[1.36] whitespace-pre-wrap text-parchment-ink",
          !expanded && "line-clamp-7",
        )}
      >
        {segments
          ? segments.map((segment, i) =>
              segment.spanIds.length > 0 ? (
                <mark
                  key={i}
                  data-slot="span-highlight"
                  data-span-ids={segment.spanIds.join(" ")}
                  data-start={starts[i]}
                  className="rounded-sm bg-parchment-accent/20 text-inherit"
                >
                  {segment.text}
                </mark>
              ) : (
                <span key={i} data-start={starts[i]}>
                  {segment.text}
                </span>
              ),
            )
          : text}
      </p>
      {spans.length > 0 && <LinkedPassages spans={spans} />}
      <div className="flex items-center justify-between gap-3">
        <Button
          variant="ghost"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="text-[13px] font-semibold text-parchment-accent"
        >
          {expanded ? "Show less" : "⌄  Show full argument"}
        </Button>
        {structuring && (
          <span role="status" className="text-xs text-parchment-muted-ink">
            Structuring…
          </span>
        )}
      </div>
    </div>
  )
}

// Where each segment starts in the text: the segments join back to the text, so each start is the length before it.
function segmentStarts(texts: string[]): number[] {
  const starts: number[] = []
  let offset = 0
  for (const t of texts) {
    starts.push(offset)
    offset += t.length
  }
  return starts
}

// The passages with what rests on each. A lost passage is named as changed and shows the quote saved when it was linked.
function LinkedPassages({ spans }: { spans: ArgumentSpan[] }) {
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3">
      <h3 className="text-[12px] font-semibold uppercase tracking-wide text-parchment-muted-ink">Linked passages</h3>
      <ul aria-label="Linked passages" className="flex flex-col gap-3">
        {spans.map((s) => (
          <li key={s.id} data-slot="linked-passage" className="flex flex-col gap-1 text-sm">
            <q className="text-parchment-ink">{s.quote}</q>
            {s.status === "lost" && (
              <span className="text-xs text-parchment-muted-ink">Passage changed: this passage is no longer in the text. The saved quote is shown.</span>
            )}
            {s.claims.length > 0 && (
              <ul aria-label="Claims behind this passage" className="list-disc pl-5 text-parchment-muted-ink">
                {s.claims.map((c) => (
                  <li key={`c${c.id}`}>{c.text}</li>
                ))}
              </ul>
            )}
            {s.bookmarks.length > 0 && (
              <ul aria-label="Bookmarks behind this passage" className="list-disc pl-5 text-parchment-muted-ink">
                {s.bookmarks.map((b) => (
                  <li key={`b${b.id}`}>{b.title}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

