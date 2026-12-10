import { ClaimRow } from "@/components/design/claim-row"
import { claimRowState } from "@/components/design/claim-row-state"
import type { Claim } from "@/lib/claims"
import { cn } from "@/lib/utils"

export type ClaimTreeProps = {
  claims: Claim[]
  // Controlled by the host: which claim the reading pane belongs to, and which is being searched.
  selectedClaimId?: string | null
  searchingClaimId?: string | null
  // Claims that already have a reading found.
  savedClaimIds?: readonly string[]
  onFindReading?: (claimId: string) => void
  className?: string
}

// The claims as one flat list. Each row is a claim; nothing nests and nothing collapses.
// Ids may repeat, so rows are keyed by position.
export function ClaimTree({
  claims,
  selectedClaimId = null,
  searchingClaimId = null,
  savedClaimIds = [],
  onFindReading,
  className,
}: ClaimTreeProps) {
  return (
    <div data-slot="claim-tree" aria-label="Claims" className={cn("flex flex-col gap-2", className)}>
      {claims.map((claim, index) => (
        <ClaimRow
          key={index}
          claimId={claim.id}
          text={claim.text}
          evidence={claim.evidence}
          note={claim.note}
          recency={claim.recency}
          state={claimRowState({
            evidence: claim.evidence,
            isSelected: selectedClaimId === claim.id,
            isSearching: searchingClaimId === claim.id,
          })}
          readingSaved={savedClaimIds.includes(claim.id)}
          onFindReading={() => onFindReading?.(claim.id)}
        />
      ))}
    </div>
  )
}
