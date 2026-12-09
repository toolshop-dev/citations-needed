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
  // Opens the ancestors of this claim so its row is in the DOM (a link to a claim names it). Starts no search.
  focusClaimId?: string | null
  // Claims that already have a reading found.
  savedClaimIds?: readonly string[]
  onFindReading?: (claimId: string) => void
  className?: string
}

// A row's position in the tree, e.g. "0" for the first top-level claim and "0.1" for its second sub-claim.
// Ids may repeat, so expansion is keyed by position, not by id.
const pathKey = (trail: number[]) => trail.join(".")

// Keys of the ancestors of the first claim with this id (not the claim itself), or null if absent.
function ancestorKeys(list: Claim[], id: string, trail: number[] = []): string[] | null {
  for (let i = 0; i < list.length; i++) {
    const claim = list[i]
    if (claim.id === id) return trail.map((_, n) => pathKey(trail.slice(0, n + 1)))
    const inside = ancestorKeys(claim.subclaims, id, [...trail, i])
    if (inside) return inside
  }
  return null
}

// One expansion map for the whole tree. A missing entry means the default:
// top-level claims start open, nested claims start closed.
// Expansion never calls onFindReading and never changes the selection or the search.
export function ClaimTree({
  claims,
  selectedClaimId = null,
  searchingClaimId = null,
  focusClaimId = null,
  savedClaimIds = [],
  onFindReading,
  className,
}: ClaimTreeProps) {
  const [expansion, setExpansion] = useState<Record<string, boolean>>({})

  // Reveal the ancestors of the selected and searching claims, so their rows are in the DOM.
  // Runs during render when the claims or the selection change (no effect), and only opens rows.
  const [revealed, setRevealed] = useState<{
    claims: Claim[]
    selected: string | null
    searching: string | null
    focus: string | null
  } | null>(null)
  if (
    !revealed ||
    revealed.claims !== claims ||
    revealed.selected !== selectedClaimId ||
    revealed.searching !== searchingClaimId ||
    revealed.focus !== focusClaimId
  ) {
    setRevealed({ claims, selected: selectedClaimId, searching: searchingClaimId, focus: focusClaimId })
    const keys = [selectedClaimId, searchingClaimId, focusClaimId].flatMap((id) => (id ? (ancestorKeys(claims, id) ?? []) : []))
    if (keys.some((k) => expansion[k] !== true)) {
      const next = { ...expansion }
      for (const k of keys) next[k] = true
      setExpansion(next)
    }
  }

  const setExpanded = (key: string, open: boolean) => setExpansion((prev) => ({ ...prev, [key]: open }))

  const renderClaims = (list: Claim[], depth: number, parent: number[]): ReactNode =>
    list.map((claim, index) => {
      const trail = [...parent, index]
      const key = pathKey(trail)
      const hasSubclaims = claim.subclaims.length > 0
      const open = hasSubclaims && (expansion[key] ?? depth === 0)
      return (
        <ClaimRow
          key={key}
          claimId={claim.id}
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
          onExpandedChange={(next) => setExpanded(key, next)}
          onFindReading={() => onFindReading?.(claim.id)}
        >
          {hasSubclaims ? renderClaims(claim.subclaims, depth + 1, trail) : null}
        </ClaimRow>
      )
    })

  return (
    <div data-slot="claim-tree" aria-label="Claims" className={cn("flex flex-col gap-2", className)}>
      {renderClaims(claims, 0, [])}
    </div>
  )
}
