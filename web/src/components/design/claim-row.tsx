import { Button } from "@/components/ui/button"
import { EvidenceBadge } from "@/components/design/evidence-badge"
import { type ClaimRowState } from "@/components/design/claim-row-state"
import { RECENCY_LABELS, type EvidenceType, type Recency } from "@/lib/claims"
import { LoaderCircleIcon } from "lucide-react"
import { cn } from "@/lib/utils"

export type ClaimRowProps = {
  // The claim's id, set on the row so a page can find it (data-claim-id).
  claimId?: string
  // The claim's position, two digits ("01"), shown before the text.
  number?: string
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
  number,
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
  // Pen (Claim row / selected, searching): a 3px accent left edge, a 1px accent bottom edge and the active wash.
  // Only the row's state takes the accent. A statistic claim is labelled by its evidence badge, not by the accent.
  const accented = state === "selected" || state === "searching"

  return (
    <div
      data-slot="claim-row"
      data-claim-id={claimId}
      // Focusable from script (focus returns here when the reading pane closes), not from the tab order.
      tabIndex={-1}
      data-state={state}
      className={cn(
        // A claim row is a sheet fill with 12 px padding all round and a 1px rule on its bottom edge only (the pen's Claim row,
        // bz2kD: strokeWidth bottom 1). The selected and searching rows take the active wash, a 3 px accent on the left and a
        // 1 px accent on the bottom. The text sits at the same x in every row: the accent's 3 px takes 3 of the 12 px left padding.
        "flex flex-col gap-[7px] border-b border-parchment-rule bg-parchment-sheet p-3",
        accented && "border-b-parchment-accent border-l-[3px] border-l-parchment-accent bg-parchment-active-wash pl-[9px]",
        className,
      )}
    >
      <div data-slot="claim-heading" className="flex items-baseline gap-2">
        {number && (
          <span data-slot="claim-index" className="text-[11px] font-bold text-parchment-accent">
            {number}
          </span>
        )}
        <p className="text-sm font-semibold leading-[1.46] text-parchment-ink">{text}</p>
      </div>
      {/* The pen's evidence and reading actions: the evidence chip at the left, Find reading at the right. */}
      <div data-slot="claim-actions" className="flex items-center justify-between gap-2">
        <EvidenceBadge evidence={evidence} />
        {state === "searching" ? (
          <span role="status" className="flex items-center gap-1.5 rounded-[5px] py-[5px] text-[13px] font-semibold text-parchment-accent">
            <LoaderCircleIcon className="size-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
            Loading...
          </span>
        ) : (
          showFindReading && (
            <Button variant="ghost" onClick={onFindReading} className="text-parchment-accent">
              Find reading →
            </Button>
          )
        )}
      </div>
      {note && <p className="text-xs text-parchment-muted-ink">{note}</p>}
      {recency && <p className="text-xs text-parchment-muted-ink">{RECENCY_LABELS[recency]}</p>}
    </div>
  )
}
