import { AbstractDisclosure } from "@/components/design/abstract-disclosure"
import { BookmarkNotes } from "@/components/design/bookmark-notes"
import { ProvenanceDisclosure } from "@/components/design/provenance-disclosure"
import { ReadingStatusControl, type ReadingStatus } from "@/components/design/reading-status"
import { Button } from "@/components/ui/button"
import { accessText } from "@/lib/reading"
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
      <p className="text-[11px] font-bold uppercase tracking-wide text-parchment-accent">SAVED READING</p>
      <header className="flex flex-col gap-1">
        {safeHref(b.url) ? (
          <a href={safeHref(b.url)} target="_blank" rel="noopener noreferrer" className="font-heading text-[28px] font-medium text-parchment-accent md:text-[39px] md:font-normal">
            {b.title}
            <span aria-hidden="true"> ↗</span>
          </a>
        ) : (
          <p className="font-heading text-[28px] font-medium text-parchment-accent md:text-[39px] md:font-normal">{b.title}</p>
        )}
        <p className="text-xs text-parchment-muted-ink">{[b.authors, b.year].filter(Boolean).join(" · ")}</p>
        <p className="text-xs text-parchment-positive-ink">{accessText(b.access)}</p>
      </header>
      <div aria-hidden="true" className="border-b border-border" />

      <section className="flex flex-col gap-1">
        <h2 className="text-[13px] font-bold text-parchment-accent">Bookmarked for:</h2>
        <p className="text-base text-parchment-ink">{b.claimText}</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-[13px] font-bold text-parchment-ink">Status</h2>
        <ReadingStatusControl value={b.status} onValueChange={onStatusChange} />
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-bold text-parchment-ink">Abstract</h2>
        <AbstractDisclosure abstract={b.abstract} />
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-base font-bold text-parchment-ink">Notes</h3>
        <BookmarkNotes notes={b.notes} onAddNote={onAddNote} onDeleteNote={onDeleteNote} />
      </section>

      <ProvenanceDisclosure provenance={b.provenance} crossReferences={b.crossReferences} onOpenBookmark={onOpenBookmark} />

      <Button variant="ghost" className="self-start text-parchment-destructive-ink" onClick={() => onRemove(b.id)}>
        Remove bookmark
      </Button>
    </article>
  )
}
