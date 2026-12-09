export const EVIDENCE_TYPES = ["statistic", "source", "counter", "assumption", "logic-gap", "holds"] as const
export type EvidenceType = (typeof EVIDENCE_TYPES)[number]

export type Recency = "recent" | "foundational"

export const RECENCY_LABELS: Record<Recency, string> = {
  recent: "Needs recent sources",
  foundational: "Foundational reading is fine",
}

export const EVIDENCE_LABELS: Record<EvidenceType, string> = {
  statistic: "Statistic needed",
  source: "Source needed",
  counter: "Counter-argument",
  assumption: "Assumption",
  "logic-gap": "Logic gap",
  holds: "Holds as stated",
}

export type Claim = {
  id: string
  text: string
  evidence: EvidenceType
  note?: string
  recency?: Recency
  subclaims: Claim[]
}
