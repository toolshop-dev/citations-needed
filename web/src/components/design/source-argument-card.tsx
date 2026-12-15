import { useRef, useState } from "react"
import { PanelLeftOpenIcon } from "lucide-react"
import { StructuringProgress } from "@/components/design/structuring-progress"
import { type ArgumentSpan, highlightSegments, passageRangeFromSelection } from "@/lib/spans"
import { cn } from "@/lib/utils"

export type SourceArgumentCardProps = {
  text: string
  // The passages linked to claims or bookmarks. Found ones are highlighted in the text.
  spans?: ArgumentSpan[]
  structuring?: boolean
  // Called with the passage the user selected in the text: its UTF-16 range and the text it covers.
  onPassageSelected?: (passage: { start: number; end: number; quote: string }) => void
  // Shown while the reading pane clips the source: restores the full source column (the reading pane closes).
  onReveal?: () => void
  // inline: the desktop source column, with a 28 px toolbar. dialog: the phone card, with no toolbar rule and the text
  // clamped to 7 lines behind a show-full toggle.
  presentation?: "inline" | "dialog"
  className?: string
}

// The argument as the user wrote it. Read-only: no editable control is rendered. The sheet tint and the rule
// belong to the source column, not to this card (Source arguments, HSSc8).
export function SourceArgumentCard({
  text,
  spans = [],
  structuring = false,
  onPassageSelected,
  onReveal,
  presentation = "inline",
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
    <div data-slot="source-argument-card" className={cn("flex flex-col gap-[18px]", className)}>
      <div className={cn("flex items-center gap-2", !dialog && "h-7 border-b border-parchment-rule")}>
        <span
          className={cn(
            "font-bold uppercase text-parchment-accent",
            dialog ? "text-[11px] tracking-[1.35px]" : "text-[10px] tracking-[1.1px]",
          )}
        >
          SOURCE ARGUMENT
        </span>
        {onReveal ? (
          <button
            type="button"
            aria-label="Show the full source argument"
            onClick={onReveal}
            className="flex size-7 items-center justify-center rounded-sm text-parchment-accent hover:bg-parchment-active-wash focus-visible:outline-2 focus-visible:outline-parchment-accent"
          >
            <PanelLeftOpenIcon aria-hidden="true" className="size-4" />
          </button>
        ) : null}
      </div>
      <p
        ref={textRef}
        // The plain text is the paragraph's own text, so its start is the paragraph's.
        data-start={segments ? undefined : 0}
        onMouseUp={readSelection}
        onKeyUp={readSelection}
        className={cn("font-sans text-[16px] leading-[1.46] whitespace-pre-wrap text-parchment-ink", dialog && !expanded && "line-clamp-7")}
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
      {structuring && <StructuringProgress />}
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
