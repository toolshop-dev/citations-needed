import { ChosenChip } from "@/components/design/chosen-chip"
import type { CrossReference } from "@/types/bookmarks"

type ProvenanceCrossReferencesProps = {
  crossReferences: CrossReference
  onOpenBookmark: (id: string) => void
}

export function ProvenanceCrossReferences({ crossReferences, onOpenBookmark }: ProvenanceCrossReferencesProps) {
  const { surfacedFor, otherBookmarks } = crossReferences
  const count = surfacedFor.length

  return (
    <div className="flex flex-col gap-[11px]">
      <p className="text-[11px] font-bold tracking-[1.25px] text-parchment-accent uppercase">CROSS-REFERENCES</p>
      <div className="flex flex-col gap-2">
        <p className="text-[13px] leading-[1.44] text-parchment-muted-ink">{`Surfaced for ${count} ${count === 1 ? "claim" : "claims"}:`}</p>
        <ul className="flex flex-col gap-2">
          {surfacedFor.map((claim) => (
            <li key={claim.claimId} className="flex items-center justify-between gap-[10px] text-[13px] leading-[1.44] text-parchment-muted-ink">
              <span>{claim.current ? `${claim.text} (this bookmark)` : claim.text}</span>
              {claim.selected ? <ChosenChip /> : null}
            </li>
          ))}
        </ul>
      </div>

      {otherBookmarks.length === 0 ? (
        <p className="text-[13px] leading-[1.44] text-parchment-muted-ink">No other bookmarks for this work.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {otherBookmarks.map((b) => (
            <li key={b.id}>
              <button type="button" onClick={() => onOpenBookmark(b.id)} className="text-left text-[13px] leading-[1.44] text-parchment-accent">
                {`Also bookmarked for: ${b.claimText}`}
                <span aria-hidden="true"> ↗</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
