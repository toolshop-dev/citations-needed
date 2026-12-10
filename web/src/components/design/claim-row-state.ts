import type { EvidenceType } from "@/lib/claims"

export const CLAIM_ROW_STATES = ["searching", "selected", "unflagged", "flagged"] as const
export type ClaimRowState = (typeof CLAIM_ROW_STATES)[number]

export type ClaimRowStateInput = {
  evidence: EvidenceType
  isSelected: boolean
  isSearching: boolean
}

// One state per row. Precedence: searching, selected, unflagged, then flagged for every other claim.
export function claimRowState({ evidence, isSelected, isSearching }: ClaimRowStateInput): ClaimRowState {
  if (isSearching) return "searching"
  if (isSelected) return "selected"
  if (evidence === "holds") return "unflagged"
  return "flagged"
}
