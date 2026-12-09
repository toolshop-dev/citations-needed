import { AbstractDisclosure } from "@/components/design/abstract-disclosure"
import { BookmarkNotes } from "@/components/design/bookmark-notes"
import { ProvenanceDisclosure } from "@/components/design/provenance-disclosure"
import { ReadingStatusControl, type ReadingStatus } from "@/components/design/reading-status"
import { Button } from "@/components/ui/button"
import type { Bookmark } from "@/types/bookmarks"

type BookmarkDetailProps = {
  bookmark: Bookmark
  onStatusChange: (status: ReadingStatus) => void
  onAddNote: (text: string) => void
  onDeleteNote: (noteId: string) => void
  onRemove: (id: string) => void
  onOpenBookmark: (id: string) => void
}

export function BookmarkDetail({
  bookmark: b,
  onStatusChange,
  onAddNote,
  onDeleteNote,
  onRemove,
  onOpenBookmark,
}: BookmarkDetailProps) {
  return (
    <article className="flex min-w-0 flex-col gap-5 text-parchment-accent">
      <header className="flex flex-col gap-1">
        <a href={b.url} className="font-serif text-lg font-semibold underline">
          {b.title}
        </a>
        <p className="text-xs text-parchment-muted-ink">{`${b.authors} · ${b.year} · ${b.access}`}</p>
      </header>

      <section className="flex flex-col gap-1">
        <h2 className="text-xs font-semibold text-parchment-muted-ink">Bookmarked for:</h2>
        <p className="text-sm">{b.claimText}</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="sr-only">Status</h2>
        <ReadingStatusControl value={b.status} onValueChange={onStatusChange} />
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xs font-semibold text-parchment-muted-ink">Abstract</h2>
        <AbstractDisclosure abstract={b.abstract} />
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold text-parchment-muted-ink">Notes</h3>
        <BookmarkNotes notes={b.notes} onAddNote={onAddNote} onDeleteNote={onDeleteNote} />
      </section>

      <ProvenanceDisclosure provenance={b.provenance} claimId={b.claimId} onOpenBookmark={onOpenBookmark} />

      <Button variant="ghost" className="self-start text-destructive" onClick={() => onRemove(b.id)}>
        Remove bookmark
      </Button>
    </article>
  )
}
