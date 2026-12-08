import { useState, type ReactNode } from "react"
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

// One expansion map for the whole tree. A missing entry means the default:
// top-level claims start open, nested claims start closed.
// Expansion never calls onFindReading and never changes the selection.
export function ClaimTree({
  claims,
  selectedClaimId = null,
  searchingClaimId = null,
  savedClaimIds = [],
  onFindReading,
  className,
}: ClaimTreeProps) {
  const [expansion, setExpansion] = useState<Record<string, boolean>>({})

  const setExpanded = (id: string, open: boolean) => setExpansion((prev) => ({ ...prev, [id]: open }))

  const renderClaims = (list: Claim[], depth: number): ReactNode =>
    list.map((claim) => {
      const hasSubclaims = claim.subclaims.length > 0
      const open = hasSubclaims && (expansion[claim.id] ?? depth === 0)
      return (
        <ClaimRow
          key={claim.id}
          text={claim.text}
          evidence={claim.evidence}
          note={claim.note}
          recency={claim.recency}
          state={claimRowState({
            depth,
            evidence: claim.evidence,
            hasSubclaims,
            isSelected: selectedClaimId === claim.id,
            isSearching: searchingClaimId === claim.id,
          })}
          subclaimCount={claim.subclaims.length}
          readingSaved={savedClaimIds.includes(claim.id)}
          expanded={hasSubclaims ? open : undefined}
          onExpandedChange={(next) => setExpanded(claim.id, next)}
          onFindReading={() => onFindReading?.(claim.id)}
        >
          {hasSubclaims ? renderClaims(claim.subclaims, depth + 1) : null}
        </ClaimRow>
      )
    })

  return (
    <div data-slot="claim-tree" aria-label="Claims" className={cn("flex flex-col gap-2", className)}>
      {renderClaims(claims, 0)}
    </div>
  )
}
