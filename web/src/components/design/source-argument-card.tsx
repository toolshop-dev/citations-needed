import { useState } from "react"
import { Button } from "@/components/ui/button"
import { type ArgumentSpan, highlightSegments } from "@/lib/spans"
import { cn } from "@/lib/utils"

export type SourceArgumentCardProps = {
  text: string
  // The passages linked to claims or bookmarks. Found ones are highlighted in the text; each is listed with what rests on it.
  spans?: ArgumentSpan[]
  structuring?: boolean
  // Starting state of the full-text toggle. The user can change it.
  defaultExpanded?: boolean
  className?: string
}

// The argument as the user wrote it. Read-only: no editable control is rendered.
export function SourceArgumentCard({ text, spans = [], structuring = false, defaultExpanded = false, className }: SourceArgumentCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded)
  const segments = spans.length > 0 ? highlightSegments(text, spans) : null
  return (
    <div
      data-slot="source-argument-card"
      className={cn("flex flex-col gap-2 rounded-[var(--radius)] border border-border bg-card p-4", className)}
    >
      <p
        className={cn(
          "text-[15px] leading-relaxed whitespace-pre-wrap text-parchment-ink",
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
                  className="rounded-sm bg-parchment-accent/20 text-inherit"
                >
                  {segment.text}
                </mark>
              ) : (
                <span key={i}>{segment.text}</span>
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
          className="text-parchment-accent"
        >
          {expanded ? "Show less" : "Show full argument"}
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

