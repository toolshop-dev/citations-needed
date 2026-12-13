import { Button } from "@/components/ui/button"
import { EvidenceBadge } from "@/components/design/evidence-badge"
import { type ClaimRowState } from "@/components/design/claim-row-state"
import { RECENCY_LABELS, type EvidenceType, type Recency } from "@/lib/claims"
import { LoaderCircleIcon } from "lucide-react"
import { cn } from "@/lib/utils"

export type ClaimRowProps = {
  // The claim's id, set on the row so a page can find it (data-claim-id).
  claimId?: string
  text: string
  evidence: EvidenceType
  state: ClaimRowState
  note?: string
  recency?: Recency
  onFindReading?: () => void
  className?: string
}

export function ClaimRow({
  claimId,
  text,
  evidence,
  state,
  note,
  recency,
  onFindReading,
  className,
}: ClaimRowProps) {
  // Holds-as-stated claims never get Find reading (spec 5.4).
  const showFindReading = state !== "searching" && state !== "unflagged" && evidence !== "holds"

  return (
    <div
      data-slot="claim-row"
      data-claim-id={claimId}
      data-state={state}
      className={cn(
        "flex flex-col gap-[7px] rounded-[var(--radius)] border border-border bg-card p-3",
        // Pen (Claim row / selected): a 3px accent left edge and a 1px accent bottom edge, nothing else.
        state === "selected" && "border-t-0 border-r-0 border-b-parchment-accent border-l-[3px] border-l-parchment-accent bg-parchment-active-wash",
        className,
      )}
    >
      <p className="text-sm font-semibold leading-[1.46] text-parchment-ink">{text}</p>
      <EvidenceBadge evidence={evidence} />
      {note && <p className="text-[13px] text-parchment-muted-ink">{note}</p>}
      {recency && <p className="text-xs text-parchment-muted-ink">{RECENCY_LABELS[recency]}</p>}
      <div className="flex flex-wrap items-center gap-3">
        {state === "searching" ? (
          <span role="status" className="flex items-center gap-1.5 rounded-[5px] py-[5px] text-[13px] font-semibold text-parchment-accent">
            <LoaderCircleIcon className="size-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
            Reading in progress…
          </span>
        ) : (
          showFindReading && (
            <Button variant="ghost" onClick={onFindReading} className="text-parchment-accent">
              Find reading →
            </Button>
          )
        )}
      </div>
    </div>
  )
}
