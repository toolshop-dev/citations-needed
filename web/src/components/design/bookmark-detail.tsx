import { useState } from "react"
import { AbstractDisclosure } from "@/components/design/abstract-disclosure"
import { BookmarkNotes } from "@/components/design/bookmark-notes"
import { ProvenanceDisclosure } from "@/components/design/provenance-disclosure"
import { ReadingStatusControl, type ReadingStatus } from "@/components/design/reading-status"
import { Button } from "@/components/ui/button"
import { accessText } from "@/lib/reading"
import { hashHref } from "@/lib/router"
import { safeHref } from "@/lib/safe-href"
import type { ArgumentSpan } from "@/lib/spans"
import type { Bookmark } from "@/types/bookmarks"

type BookmarkDetailProps = {
  bookmark: Bookmark
  onStatusChange: (status: ReadingStatus) => void
  onAddNote: (text: string) => void
  onDeleteNote: (noteId: string) => void
  onRemove: (id: string) => void
  onOpenBookmark: (id: string) => void
  // The argument's passages, offered for linking to this bookmark. Without onLinkPassage no link control is shown.
  argumentSpans?: ArgumentSpan[]
  onLinkPassage?: (spanId: string) => void
}

export function BookmarkDetail({
  bookmark: b,
  onStatusChange,
  onAddNote,
  onDeleteNote,
  onRemove,
  onOpenBookmark,
  argumentSpans = [],
  onLinkPassage,
}: BookmarkDetailProps) {
  // Found passages of the argument that this bookmark is not linked to yet.
  const passages = b.passages ?? []
  const linkable = argumentSpans.filter((s) => s.status === "found" && !passages.some((p) => p.id === String(s.id)))
  return (
    <article className="flex min-w-0 flex-col gap-5 text-parchment-accent">
      <p className="text-[11px] font-bold uppercase tracking-wide text-parchment-accent">SAVED READING</p>
      <header className="flex flex-col gap-1">
        {safeHref(b.url) ? (
          <a href={safeHref(b.url)} target="_blank" rel="noopener noreferrer" className="font-heading text-[30px] text-parchment-accent md:text-[39px]">
            {b.title}
            <span aria-hidden="true"> ↗</span>
          </a>
        ) : (
          <p className="font-heading text-[30px] text-parchment-accent md:text-[39px]">{b.title}</p>
        )}
        <p className="text-xs text-parchment-muted-ink">{[b.authors, b.year].filter(Boolean).join(" · ")}</p>
        <p className="text-xs text-parchment-muted-ink">{accessText(b.access)}</p>
      </header>

      <section className="flex flex-col gap-1">
        <h2 className="text-[13px] font-bold text-parchment-accent">Bookmarked for:</h2>
        <p className="text-sm">{b.claimText}</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-[13px] font-bold text-parchment-ink">Passages</h2>
        {passages.length > 0 ? (
          <ul aria-label="Passages" className="flex flex-col gap-2">
            {passages.map((p) => (
              <li key={p.id} className="flex flex-col gap-1 text-sm">
                <q className="text-parchment-ink">{p.quote}</q>
                {p.status === "lost" ? (
                  <span className="text-xs text-parchment-muted-ink">Passage changed: the saved quote is shown.</span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-parchment-muted-ink">No passage is linked yet.</p>
        )}
        {onLinkPassage && linkable.length > 0 ? <LinkPassage spans={linkable} onLink={onLinkPassage} /> : null}
      </section>

      {b.workId !== undefined ? (
        <section className="flex flex-col gap-1">
          <h2 className="text-[13px] font-bold text-parchment-ink">Used in</h2>
          <a href={hashHref(`/works/${b.workId}`)} className="text-sm underline">Every use of this work</a>
        </section>
      ) : null}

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

// Picks one of the argument's passages and links it to the bookmark. The choice clears once it is sent.
function LinkPassage({ spans, onLink }: { spans: ArgumentSpan[]; onLink: (spanId: string) => void }) {
  const [spanId, setSpanId] = useState("")
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="Passage to link"
        value={spanId}
        onChange={(e) => setSpanId(e.target.value)}
        className="min-w-0 flex-1 rounded-[var(--radius)] border border-border bg-card px-2.5 py-[9px] text-[13px] text-parchment-ink"
      >
        <option value="">Choose a passage</option>
        {spans.map((s) => (
          <option key={s.id} value={String(s.id)}>
            {s.quote}
          </option>
        ))}
      </select>
      <Button
        variant="outline"
        disabled={spanId === ""}
        onClick={() => {
          onLink(spanId)
          setSpanId("")
        }}
      >
        Link passage
      </Button>
    </div>
  )
}
