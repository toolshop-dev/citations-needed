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
    <div className="flex flex-col gap-[7px]">
      <p className={cn("break-words text-sm leading-[1.44] text-parchment-muted-ink", !expanded && "line-clamp-5")}>{abstract}</p>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="self-start py-1.5 text-[13px] font-semibold text-parchment-accent"
      >
        {expanded ? "⌃  Hide full abstract" : "⌄  Show full abstract"}
      </button>
    </div>
  )
}
