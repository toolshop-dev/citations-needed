import { useState } from "react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export type SourceArgumentCardProps = {
  text: string
  structuring?: boolean
  // Starting state of the full-text toggle. The user can change it.
  defaultExpanded?: boolean
  className?: string
}

// The argument as the user wrote it. Read-only: no editable control is rendered.
export function SourceArgumentCard({ text, structuring = false, defaultExpanded = false, className }: SourceArgumentCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded)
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
        {text}
      </p>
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
