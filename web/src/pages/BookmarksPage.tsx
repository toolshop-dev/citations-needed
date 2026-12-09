import { useState } from "react"
import { AbstractDisclosure } from "@/components/design/abstract-disclosure"
import { BookmarkRow } from "@/components/design/bookmark-row"
import { Button } from "@/components/ui/button"
import { type BookmarkRecord, deleteBookmark } from "@/lib/api"
import { accessText } from "@/lib/reading"
import { safeHref } from "@/lib/safe-href"
import { hashHref, navigate } from "@/lib/router"

type Props = {
  id: string | null
  bookmarks: BookmarkRecord[]
  status: "loading" | "ready" | "error"
  onChanged: () => void
}

export function BookmarksPage({ id, bookmarks, status, onChanged }: Props) {
  const selected = id === null ? undefined : bookmarks.find((b) => b.id === id)
  const [actionError, setActionError] = useState<string | null>(null)

  const remove = async (bookmark: BookmarkRecord) => {
    setActionError(null)
    try {
      await deleteBookmark(bookmark.id)
      navigate("/bookmarks")
      onChanged()
    } catch {
      setActionError("Could not remove the bookmark. Try again.")
    }
  }

  return (
    <section className="flex flex-col gap-6 md:flex-row md:items-start">
      <div className="flex w-full flex-col gap-3 md:w-[300px] md:shrink-0">
        <h1 className="font-heading text-2xl text-parchment-ink">Bookmarks</h1>
        {status === "loading" ? <p className="text-sm text-parchment-muted-ink">Loading bookmarks…</p> : null}
        {status === "error" ? (
          <p role="alert" className="text-sm text-parchment-destructive-ink">Could not load your bookmarks.</p>
        ) : null}
        {status === "ready" && bookmarks.length === 0 ? (
          <div className="flex flex-col gap-1">
            <p className="text-sm font-semibold text-parchment-accent">No bookmarks yet.</p>
            <p className="text-sm text-parchment-muted-ink">Open Find reading on a claim, then bookmark a result.</p>
          </div>
        ) : null}
        {bookmarks.map((b) => (
          <BookmarkRow key={b.id} bookmark={b} selected={b.id === selected?.id} onSelect={(next) => navigate(`/bookmarks/${next}`)} />
        ))}
      </div>

      <div className="min-w-0 flex-1">
        {selected ? (
          <article className="flex min-w-0 flex-col gap-5 text-parchment-accent">
            <header className="flex flex-col gap-1">
              {safeHref(selected.url) ? (
                <a href={safeHref(selected.url)} target="_blank" rel="noopener noreferrer" className="font-serif text-lg font-semibold underline">
                  {selected.title}
                </a>
              ) : (
                <p className="font-serif text-lg font-semibold">{selected.title}</p>
              )}
              <p className="text-xs text-parchment-muted-ink">{[selected.authors, selected.year].filter(Boolean).join(" · ")}</p>
              <p className="text-xs text-parchment-muted-ink">{accessText(selected.access)}</p>
            </header>
            <section className="flex flex-col gap-1">
              <h2 className="text-xs font-semibold text-parchment-muted-ink">Bookmarked for:</h2>
              <p className="text-sm">{selected.claimText}</p>
            </section>
            {selected.workId !== undefined ? (
              <section className="flex flex-col gap-1">
                <h2 className="text-xs font-semibold text-parchment-muted-ink">Used in</h2>
                <a href={hashHref(`/works/${selected.workId}`)} className="text-sm underline">Every use of this work</a>
              </section>
            ) : null}
            <section className="flex flex-col gap-2">
              <h2 className="text-xs font-semibold text-parchment-muted-ink">Abstract</h2>
              <AbstractDisclosure abstract={selected.abstract || null} />
            </section>
            {actionError ? (
              <p role="alert" className="text-sm text-parchment-destructive-ink">{actionError}</p>
            ) : null}
            <Button variant="ghost" className="self-start text-parchment-destructive-ink" onClick={() => remove(selected)}>
              Remove bookmark
            </Button>
          </article>
        ) : status === "ready" && bookmarks.length > 0 ? (
          <p className="text-sm text-parchment-muted-ink">Select a bookmark to see its details and notes.</p>
        ) : null}
      </div>
    </section>
  )
}
