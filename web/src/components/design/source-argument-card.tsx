import { type ReactNode, useRef, useState } from "react"
import { type ArgumentSpan, highlightSegments, passageRangeFromSelection } from "@/lib/spans"
import { cn } from "@/lib/utils"

export type SourceArgumentCardProps = {
  text: string
  // The passages linked to claims or bookmarks. Found ones are highlighted in the text.
  spans?: ArgumentSpan[]
  // Called with the passage the user selected in the text: its UTF-16 range and the text it covers.
  onPassageSelected?: (passage: { start: number; end: number; quote: string }) => void
  // inline: the desktop source column, with a 28 px toolbar. dialog: the phone card, with no toolbar rule and the text
  // clamped to 7 lines behind a show-full toggle.
  presentation?: "inline" | "dialog"
  // Shown at the foot of the card, after the text. The phone structuring progress box sits here (Argument · Structuring · Phone, Pubpl).
  footer?: ReactNode
  className?: string
}

// The argument as the user wrote it. Read-only: no editable control is rendered. The sheet tint and the rule
// belong to the source column, not to this card (Source arguments, HSSc8).
export function SourceArgumentCard({
  text,
  spans = [],
  onPassageSelected,
  presentation = "inline",
  footer,
  className,
}: SourceArgumentCardProps) {
  const [expanded, setExpanded] = useState(false)
  const dialog = presentation === "dialog"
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
    // The phone card has the pen's sheet fill, rule border, 6 px radius, 18 px padding and 11 px gap (Argument card, OJo6r and vl6zX).
    <div data-slot="source-argument-card" className={cn("flex flex-col", dialog ? "gap-[11px] rounded-[6px] border border-parchment-rule bg-parchment-sheet p-[18px]" : "gap-[18px]", className)}>
      <div className={cn("flex items-center gap-2", !dialog && "h-7 border-b border-parchment-rule")}>
        <span
          className={cn(
            "font-bold uppercase text-parchment-accent",
            dialog ? "text-[11px] tracking-[1.35px]" : "text-[10px] tracking-[1.1px]",
          )}
        >
          SOURCE ARGUMENT
        </span>
      </div>
      <p
        ref={textRef}
        // The plain text is the paragraph's own text, so its start is the paragraph's.
        data-start={segments ? undefined : 0}
        onMouseUp={readSelection}
        onKeyUp={readSelection}
        // The desktop argument text is 536 px wide (the pen's Source argument text, vhcyt), within the source column.
        className={cn("font-sans text-[16px] leading-[1.46] whitespace-pre-wrap text-parchment-ink", !dialog && "max-w-[536px]", dialog && !expanded && "line-clamp-7")}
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
      {dialog && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="self-start py-[5px] text-[13px] font-semibold text-parchment-accent"
        >
          {expanded ? "⌃  Hide full argument" : "⌄  Show full argument"}
        </button>
      )}
      {footer}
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
