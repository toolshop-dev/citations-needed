import { useState } from "react"
import { cn } from "@/lib/utils"

type AbstractDisclosureProps = {
  abstract: string | null
  defaultExpanded?: boolean
}

export function AbstractDisclosure({ abstract, defaultExpanded = false }: AbstractDisclosureProps) {
  const [expanded, setExpanded] = useState(defaultExpanded)

  if (abstract === null) {
    return <p className="text-sm text-parchment-muted-ink">No abstract was returned for this record.</p>
  }

  return (
    <div className="flex flex-col gap-1">
      <p className={cn("break-words text-sm text-parchment-accent", !expanded && "line-clamp-5")}>{abstract}</p>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="self-start text-xs font-semibold text-parchment-accent underline"
      >
        {expanded ? "Hide abstract" : "Show abstract"}
      </button>
    </div>
  )
}
