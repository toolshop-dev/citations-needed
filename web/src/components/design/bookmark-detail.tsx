import { AbstractDisclosure } from "@/components/design/abstract-disclosure"
import { BookmarkNotes } from "@/components/design/bookmark-notes"
import { ProvenanceDisclosure } from "@/components/design/provenance-disclosure"
import { ReadingStatusControl, type ReadingStatus } from "@/components/design/reading-status"
import { Button } from "@/components/ui/button"
import { accessText } from "@/lib/reading"
import { hashHref } from "@/lib/router"
import { safeHref } from "@/lib/safe-href"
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
        {safeHref(b.url) ? (
          <a href={safeHref(b.url)} target="_blank" rel="noopener noreferrer" className="font-serif text-lg font-semibold underline">
            {b.title}
          </a>
        ) : (
          <p className="font-serif text-lg font-semibold">{b.title}</p>
        )}
        <p className="text-xs text-parchment-muted-ink">{[b.authors, b.year].filter(Boolean).join(" · ")}</p>
        <p className="text-xs text-parchment-muted-ink">{accessText(b.access)}</p>
      </header>

      <section className="flex flex-col gap-1">
        <h2 className="text-xs font-semibold text-parchment-muted-ink">Bookmarked for:</h2>
        <p className="text-sm">{b.claimText}</p>
      </section>

      {b.workId !== undefined ? (
        <section className="flex flex-col gap-1">
          <h2 className="text-xs font-semibold text-parchment-muted-ink">Used in</h2>
          <a href={hashHref(`/works/${b.workId}`)} className="text-sm underline">Every use of this work</a>
        </section>
      ) : null}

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

      <ProvenanceDisclosure provenance={b.provenance} crossReferences={b.crossReferences} onOpenBookmark={onOpenBookmark} />

      <Button variant="ghost" className="self-start text-parchment-destructive-ink" onClick={() => onRemove(b.id)}>
        Remove bookmark
      </Button>
    </article>
  )
}
