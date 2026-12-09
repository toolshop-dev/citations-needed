import { EVIDENCE_LABELS, type EvidenceType } from "@/lib/claims"
import { cn } from "@/lib/utils"

export type EvidenceBadgeProps = {
  evidence: EvidenceType
  className?: string
}

// Full class names are written out so Tailwind generates each one.
const BADGE_TONE: Record<EvidenceType, string> = {
  statistic: "bg-parchment-statistic-wash text-parchment-statistic-ink",
  source: "bg-parchment-source-wash text-parchment-source-ink",
  counter: "bg-parchment-counter-wash text-parchment-counter-ink",
  "logic-gap": "bg-parchment-logic-gap-wash text-parchment-logic-gap-ink",
  assumption: "bg-parchment-assumption-wash text-parchment-assumption-ink",
  holds: "bg-parchment-holds-as-stated-wash text-parchment-holds-as-stated-ink",
}

// The label is always shown as text; the wash and ink are a secondary cue.
export function EvidenceBadge({ evidence, className }: EvidenceBadgeProps) {
  return (
    <span
      data-slot="evidence-badge"
      data-evidence={evidence}
      className={cn(
        "inline-flex w-fit items-center rounded-[4px] px-2 py-1 text-[11px] font-semibold",
        BADGE_TONE[evidence],
        className,
      )}
    >
      {EVIDENCE_LABELS[evidence]}
    </span>
  )
}
