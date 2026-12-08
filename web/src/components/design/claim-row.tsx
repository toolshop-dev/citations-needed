import type { ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible"
import { EvidenceBadge } from "@/components/design/evidence-badge"
import { type ClaimRowState } from "@/components/design/claim-row-state"
import { RECENCY_LABELS, type EvidenceType, type Recency } from "@/lib/claims"
import { cn } from "@/lib/utils"

export type ClaimRowProps = {
  text: string
  evidence: EvidenceType
  state: ClaimRowState
  note?: string
  recency?: Recency
  subclaimCount?: number
  readingSaved?: boolean
  expanded?: boolean
  onExpandedChange?: (expanded: boolean) => void
  onFindReading?: () => void
  // Sub-claim rows, shown in the collapsible panel.
  children?: ReactNode
  className?: string
}

export function ClaimRow({
  text,
  evidence,
  state,
  note,
  recency,
  subclaimCount = 0,
  readingSaved = false,
  expanded,
  onExpandedChange,
  onFindReading,
  children,
  className,
}: ClaimRowProps) {
  const hasSubclaims = subclaimCount > 0
  const showFindReading = state !== "searching" && state !== "unflagged"

  return (
    <div
      data-slot="claim-row"
      data-state={state}
      className={cn(
        "flex flex-col gap-2 rounded-[var(--radius)] border border-border bg-card px-4 py-3",
        state === "selected" && "bg-parchment-selected-wash",
        state === "nested" || state === "nested-counter" ? "ml-6" : undefined,
        className,
      )}
    >
      <Collapsible open={expanded} onOpenChange={(open) => onExpandedChange?.(open)}>
        <p className="text-[15px] leading-relaxed text-parchment-ink">{text}</p>
        <EvidenceBadge evidence={evidence} />
        {note && <p className="text-[13px] text-parchment-muted-ink">{note}</p>}
        {recency && <p className="text-xs text-parchment-muted-ink">{RECENCY_LABELS[recency]}</p>}
        <div className="flex flex-wrap items-center gap-3">
          {state === "searching" ? (
            <span role="status" className="text-xs text-parchment-muted-ink">
              Searching…
            </span>
          ) : (
            showFindReading && (
              <Button variant="ghost" onClick={onFindReading} className="text-parchment-accent">
                Find reading
              </Button>
            )
          )}
          {readingSaved && <span className="text-xs text-parchment-positive-ink">Reading saved</span>}
          {hasSubclaims && (
            <CollapsibleTrigger className="text-xs font-semibold text-parchment-accent">
              {subclaimCount} sub-claims
            </CollapsibleTrigger>
          )}
        </div>
        {hasSubclaims && children && <CollapsiblePanel className="flex flex-col gap-2">{children}</CollapsiblePanel>}
      </Collapsible>
    </div>
  )
}
