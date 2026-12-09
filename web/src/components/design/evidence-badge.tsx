import { EVIDENCE_LABELS, type EvidenceType } from "@/lib/claims"
import { cn } from "@/lib/utils"

export type EvidenceBadgeProps = {
  evidence: EvidenceType
  className?: string
}

// The label is always shown as text; the wash is a secondary cue.
// Only "statistic" has its own tokens so far; the other five share the count wash until #8 adds theirs.
export function EvidenceBadge({ evidence, className }: EvidenceBadgeProps) {
  const isStatistic = evidence === "statistic"
  return (
    <span
      data-slot="evidence-badge"
      data-evidence={evidence}
      className={cn(
        "inline-flex w-fit items-center rounded-full px-2 py-0.5 text-xs font-semibold",
        isStatistic ? "bg-parchment-statistic-wash text-parchment-statistic-ink" : "bg-parchment-count-wash text-parchment-muted-ink",
        className,
      )}
    >
      {EVIDENCE_LABELS[evidence]}
    </span>
  )
}
