import { useMemo, useState } from "react"
import { BookmarkDetail } from "@/components/design/bookmark-detail"
import { BookmarkFilters, NO_FILTERS, type BookmarkFilterValue } from "@/components/design/bookmark-filters"
import { BookmarkRow } from "@/components/design/bookmark-row"
import { Button } from "@/components/ui/button"
import type { ReadingStatus } from "@/components/design/reading-status"
import type { ArgumentSpan } from "@/lib/spans"
import type { Bookmark } from "@/types/bookmarks"

type BookmarksViewProps = {
  bookmarks: Bookmark[]
  layout: "split" | "stack"
  selectedId: string | null
  onSelect: (id: string) => void
  onBack: () => void
  onOpenBookmark: (id: string) => void
  onStatusChange: (id: string, status: ReadingStatus) => void
  onAddNote: (id: string, text: string) => void
  onDeleteNote: (id: string, noteId: string) => void
  onRemove: (id: string) => void
  // The passages of the selected bookmark's argument, and the link action for one of them.
  argumentSpans?: ArgumentSpan[]
  onLinkPassage?: (bookmarkId: string, spanId: string) => void
  // Stories and tests start with filters already set.
  initialFilters?: BookmarkFilterValue
}

const DAY_MS = 24 * 60 * 60 * 1000

function matches(b: Bookmark, f: BookmarkFilterValue): boolean {
  if (f.argument !== "all" && b.argumentTitle !== f.argument) return false
  if (f.claim !== "all" && b.claimText !== f.claim) return false
  if (f.evidenceType !== "all" && b.evidenceType !== f.evidenceType) return false
  if (f.savedDate !== "all") {
    const ageDays = (Date.now() - new Date(b.savedAt).getTime()) / DAY_MS
    if (ageDays > Number(f.savedDate)) return false
  }
  return true
}

const unique = (values: Array<string | null>) => [...new Set(values.filter((v): v is string => v !== null))].sort()

export function BookmarksView({
  bookmarks,
  layout,
  selectedId,
  onSelect,
  onBack,
  onOpenBookmark,
  onStatusChange,
  onAddNote,
  onDeleteNote,
  onRemove,
  argumentSpans = [],
  onLinkPassage,
  initialFilters = NO_FILTERS,
}: BookmarksViewProps) {
  const [filters, setFilters] = useState<BookmarkFilterValue>(initialFilters)

  const options = useMemo(
    () => ({
      arguments: unique(bookmarks.map((b) => b.argumentTitle)),
      claims: unique(bookmarks.map((b) => b.claimText)),
      evidenceTypes: unique(bookmarks.map((b) => b.evidenceType)),
    }),
    [bookmarks],
  )

  const visible = bookmarks.filter((b) => matches(b, filters))
  const selected = bookmarks.find((b) => b.id === selectedId) ?? null

  const list = (
    <section aria-label="Bookmarks" className="flex min-w-0 flex-col gap-3">
      {bookmarks.length === 0 ? (
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold text-parchment-accent">No bookmarks yet.</p>
          <p className="text-sm text-parchment-muted-ink">Open Find reading on a claim, then bookmark a result.</p>
        </div>
      ) : (
        <>
          <BookmarkFilters
            value={filters}
            options={options}
            onChange={setFilters}
            onClear={() => setFilters(NO_FILTERS)}
          />
          {visible.length === 0 ? (
            <p className="text-sm text-parchment-muted-ink">No bookmarks match these filters.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {visible.map((b) => (
                <li key={b.id}>
                  <BookmarkRow bookmark={b} selected={b.id === selectedId} onSelect={onSelect} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )

  const detailFor = (b: Bookmark) => (
    <BookmarkDetail
      key={b.id}
      bookmark={b}
      onStatusChange={(status) => onStatusChange(b.id, status)}
      onAddNote={(text) => onAddNote(b.id, text)}
      onDeleteNote={(noteId) => onDeleteNote(b.id, noteId)}
      onRemove={onRemove}
      onOpenBookmark={onOpenBookmark}
      argumentSpans={argumentSpans}
      onLinkPassage={onLinkPassage ? (spanId) => onLinkPassage(b.id, spanId) : undefined}
    />
  )

  if (layout === "stack") {
    if (selected) {
      return (
        <div className="flex flex-col gap-4">
          <Button variant="ghost" className="self-start" onClick={onBack}>
            Back to bookmarks
          </Button>
          {detailFor(selected)}
        </div>
      )
    }
    return list
  }

  return (
    <div className="grid grid-cols-[300px_minmax(0,1fr)] gap-6">
      {list}
      <div className="min-w-0">
        {selected ? (
          detailFor(selected)
        ) : bookmarks.length > 0 ? (
          <p className="text-sm text-parchment-muted-ink">Select a bookmark to see its details and notes.</p>
        ) : null}
      </div>
    </div>
  )
}
