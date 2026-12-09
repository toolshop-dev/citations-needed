import type { EvidenceType } from "@/lib/claims"

export const CLAIM_ROW_STATES = [
  "parent",
  "nested",
  "selected",
  "searching",
  "unflagged",
  "nested-counter",
  "flagged",
] as const
export type ClaimRowState = (typeof CLAIM_ROW_STATES)[number]

export type ClaimRowStateInput = {
  depth: number
  evidence: EvidenceType
  hasSubclaims: boolean
  isSelected: boolean
  isSearching: boolean
}

// One state per row. Precedence: searching, selected, unflagged, nested-counter, nested, parent, flagged.
export function claimRowState({ depth, evidence, hasSubclaims, isSelected, isSearching }: ClaimRowStateInput): ClaimRowState {
  if (isSearching) return "searching"
  if (isSelected) return "selected"
  if (evidence === "holds") return "unflagged"
  if (depth > 0 && hasSubclaims) return "nested-counter"
  if (depth > 0) return "nested"
  if (hasSubclaims) return "parent"
  return "flagged"
}
