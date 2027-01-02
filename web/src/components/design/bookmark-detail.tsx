import { AbstractDisclosure } from "@/components/design/abstract-disclosure"
import { BookmarkNotes } from "@/components/design/bookmark-notes"
import { ProvenanceDisclosure } from "@/components/design/provenance-disclosure"
import { ReadingStatusControl, type ReadingStatus } from "@/components/design/reading-status"
import { Button } from "@/components/ui/button"
import { bookmarkMetadata, shortAuthors } from "@/lib/bookmark-view"
import { accessText } from "@/lib/reading"
import { safeHref } from "@/lib/safe-href"
import { cn } from "@/lib/utils"
import type { Bookmark } from "@/types/bookmarks"

type BookmarkDetailProps = {
  bookmark: Bookmark
  // Split: the detail beside the list, with its own label, title and metadata. Stack (phone): the page's masthead
  // shows the title and metadata, so the detail starts at the access line.
  layout?: "split" | "stack"
  // Stack only: the masthead cuts a very long title to three lines, so the full title is shown here.
  fullTitleShown?: boolean
  onStatusChange: (status: ReadingStatus) => void
  onAddNote: (text: string) => void
  onDeleteNote: (noteId: string) => void
  onRemove: (id: string) => void
  onOpenBookmark: (id: string) => void
}

/** The work's title, as a link to the work when it has a safe URL. The caller sets the size and colour. */
export function WorkTitle({ bookmark: b }: { bookmark: Pick<Bookmark, "title" | "url"> }) {
  const href = safeHref(b.url)
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {b.title}
    </a>
  ) : (
    <>{b.title}</>
  )
}

// The pen's rule between sections of the detail: one pixel, in the rule colour.
const Rule = () => <div aria-hidden="true" className="h-px w-full bg-parchment-rule" />

export function BookmarkDetail({
  bookmark: b,
  layout = "split",
  fullTitleShown = false,
  onStatusChange,
  onAddNote,
  onDeleteNote,
  onRemove,
  onOpenBookmark,
}: BookmarkDetailProps) {
  const split = layout === "split"
  return (
    <article className={cn("flex min-w-0 flex-col text-parchment-accent", split ? "gap-[13px]" : "gap-5")}>
      {split ? (
        <>
          <p className="text-[11px] font-bold tracking-[1.25px] text-parchment-accent uppercase">SAVED READING</p>
          <p className="font-heading text-[39px] leading-[1.08] font-normal text-parchment-accent">
            <WorkTitle bookmark={b} />
          </p>
          <p className="text-xs leading-[1.44] text-parchment-muted-ink">{bookmarkMetadata(b)}</p>
        </>
      ) : null}
      <p className="text-xs leading-[1.44] text-parchment-positive-ink">{accessText(b.access)}</p>
      {!split && fullTitleShown ? <p className="text-sm leading-[1.44] text-parchment-ink">Full title: {b.title}</p> : null}
      {/* On phone the masthead shows the authors cut short; the full list stays here, in the scrolling detail. */}
      {!split && shortAuthors(b.authors) !== b.authors ? (
        <p className="text-xs leading-[1.44] text-parchment-muted-ink">All authors: {b.authors}</p>
      ) : null}
      <Rule />

      <h2 className="text-[13px] font-bold text-parchment-accent">Bookmarked for:</h2>
      <p className="text-base leading-[1.44] text-parchment-ink">{b.claimText}</p>

      <section className="flex flex-col gap-2">
        <h2 className="text-[13px] font-bold text-parchment-ink">Status</h2>
        <ReadingStatusControl value={b.status} onValueChange={onStatusChange} />
      </section>
      <Rule />

      <section className="flex flex-col gap-[7px]">
        <h2 className="text-base font-bold text-parchment-ink">Abstract</h2>
        <AbstractDisclosure abstract={b.abstract} />
      </section>
      <Rule />

      <section className="flex flex-col gap-[10px]">
        <h3 className="text-base font-bold text-parchment-ink">Notes</h3>
        <BookmarkNotes notes={b.notes} onAddNote={onAddNote} onDeleteNote={onDeleteNote} />
      </section>
      <Rule />

      <ProvenanceDisclosure provenance={b.provenance} crossReferences={b.crossReferences} onOpenBookmark={onOpenBookmark} />
      <Rule />

      <Button variant="destructive-ghost" className="self-start text-parchment-destructive-ink" onClick={() => onRemove(b.id)}>
        Remove bookmark
      </Button>
    </article>
  )
}
