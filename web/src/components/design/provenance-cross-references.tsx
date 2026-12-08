import { Button } from "@/components/ui/button"
import type { CrossReference } from "@/types/bookmarks"

type ProvenanceCrossReferencesProps = {
  crossReferences: CrossReference
  currentClaimId: string
  onOpenBookmark: (id: string) => void
}

export function ProvenanceCrossReferences({
  crossReferences,
  currentClaimId,
  onOpenBookmark,
}: ProvenanceCrossReferencesProps) {
  const { surfacedFor, otherBookmarks } = crossReferences
  const count = surfacedFor.length

  return (
    <div className="flex flex-col gap-3 text-sm text-parchment-accent">
      <div className="flex flex-col gap-1">
        <p className="font-semibold">{`Surfaced for ${count} ${count === 1 ? "claim" : "claims"}:`}</p>
        <ul className="flex flex-col gap-1">
          {surfacedFor.map((claim) => (
            <li key={claim.claimId} className="flex items-start gap-2">
              <span>{claim.text}</span>
              {claim.selected && <span className="text-xs text-parchment-muted-ink">selected</span>}
              {claim.claimId === currentClaimId && (
                <span className="text-xs text-parchment-muted-ink">this bookmark</span>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-1">
        <p className="font-semibold">Also bookmarked for:</p>
        {otherBookmarks.length === 0 ? (
          <p className="text-parchment-muted-ink">No other bookmarks for this work.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {otherBookmarks.map((b) => (
              <li key={b.id}>
                <Button variant="ghost" className="h-auto justify-start whitespace-normal text-left" onClick={() => onOpenBookmark(b.id)}>
                  {`${b.title}: ${b.claimText}`}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
