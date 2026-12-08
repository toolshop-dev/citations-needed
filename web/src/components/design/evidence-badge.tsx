// Full class names are written out so Tailwind generates each one.
const BADGE_CLASSES = {
  "Statistic needed": "bg-parchment-statistic-wash text-parchment-statistic-ink",
  "Source needed": "bg-parchment-source-wash text-parchment-source-ink",
  "Counter-argument": "bg-parchment-counter-wash text-parchment-counter-ink",
  "Logic gap": "bg-parchment-logic-gap-wash text-parchment-logic-gap-ink",
  Assumption: "bg-parchment-assumption-wash text-parchment-assumption-ink",
  "Holds as stated": "bg-parchment-holds-as-stated-wash text-parchment-holds-as-stated-ink",
} as const

export const EVIDENCE_VALUES = Object.keys(BADGE_CLASSES) as (keyof typeof BADGE_CLASSES)[]
export type EvidenceValue = (typeof EVIDENCE_VALUES)[number]

type EvidenceBadgeProps = {
  value: EvidenceValue
}

export function EvidenceBadge({ value }: EvidenceBadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-[4px] px-2 py-1 text-[11px] font-semibold ${BADGE_CLASSES[value]}`}
    >
      {value}
    </span>
  )
}
