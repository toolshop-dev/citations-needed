import { Button } from "@/components/ui/button"
import type { CrossReference } from "@/types/bookmarks"

type ProvenanceCrossReferencesProps = {
  crossReferences: CrossReference
  onOpenBookmark: (id: string) => void
}

export function ProvenanceCrossReferences({ crossReferences, onOpenBookmark }: ProvenanceCrossReferencesProps) {
  const { surfacedFor, otherBookmarks } = crossReferences
  const count = surfacedFor.length

  return (
    <div className="flex flex-col gap-3 text-sm text-parchment-accent">
      <p className="text-[11px] font-bold uppercase tracking-wider text-parchment-accent">CROSS-REFERENCES</p>
      <div className="flex flex-col gap-1">
        <p className="font-semibold">{`Surfaced for ${count} ${count === 1 ? "claim" : "claims"}:`}</p>
        <ul className="flex flex-col gap-1">
          {surfacedFor.map((claim) => (
            <li key={claim.claimId} className="flex items-start gap-2">
              <span>{`• ${claim.selected ? "Selected · " : ""}${claim.text}${claim.current ? " (this bookmark)" : ""}`}</span>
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
                  {b.claimText}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
