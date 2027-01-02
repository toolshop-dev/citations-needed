import { useMemo, useState } from "react"
import { Bookmark as BookmarkIcon, Download } from "lucide-react"
import { ArgumentsEmptyState } from "@/components/design/arguments-empty-state"
import { BookmarkDetail } from "@/components/design/bookmark-detail"
import { BookmarkFilters, NO_FILTERS, type BookmarkFilterValue } from "@/components/design/bookmark-filters"
import { BookmarkRow } from "@/components/design/bookmark-row"
import { Button } from "@/components/ui/button"
import { hashHref } from "@/lib/router"
import { cn } from "@/lib/utils"
import type { ReadingStatus } from "@/components/design/reading-status"
import type { Bookmark } from "@/types/bookmarks"

type BookmarksViewProps = {
  bookmarks: Bookmark[]
  layout: "split" | "stack"
  selectedId: string | null
  onSelect: (id: string) => void
  onOpenBookmark: (id: string) => void
  onStatusChange: (id: string, status: ReadingStatus) => void
  onAddNote: (id: string, text: string) => void
  onDeleteNote: (id: string, noteId: string) => void
  onRemove: (id: string) => void
  // Exports every bookmark, whatever the filters show. Without it there is no export button.
  onExport?: () => void
  exporting?: boolean
  // Stories and tests start with filters already set.
  initialFilters?: BookmarkFilterValue
  // Phone: the masthead cut the work's title, so the detail shows it in full.
  fullTitleShown?: boolean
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
  fullTitleShown = false,
  selectedId,
  onSelect,
  onOpenBookmark,
  onStatusChange,
  onAddNote,
  onDeleteNote,
  onRemove,
  onExport,
  exporting = false,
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

  // No bookmarks: one centred state for the whole page, with no list or detail column (pen w6Lip desktop, TxIYW phone).
  if (bookmarks.length === 0) {
    return (
      <section
        aria-label="Bookmarks"
        // On phone the page wrapper adds 16px above the view (max-md:pt-4), so 26px here puts the icon 42px below the masthead, as in the pen.
        className={cn("flex min-w-0 flex-col items-center", layout === "split" ? "px-10 pt-[72px] pb-10" : "px-5 pt-[26px] pb-8")}
      >
        <ArgumentsEmptyState
          icon={BookmarkIcon}
          titleSize="list"
          title="No bookmarks yet"
          guidance="Open a claim’s reading list and bookmark a result to save it here."
          action={{ label: "Browse arguments", href: hashHref("/arguments/all") }}
        />
      </section>
    )
  }

  const visible = bookmarks.filter((b) => matches(b, filters))
  const selected = bookmarks.find((b) => b.id === selectedId) ?? null

  const list = (
    <section aria-label="Bookmarks" className={cn("flex min-w-0 flex-col gap-[14px]", layout === "split" && "pt-[18px] pr-4 pb-8 pl-6 xl:pl-10")}>
      {onExport ? (
        <Button variant="outline" className="self-start" onClick={onExport} disabled={exporting}>
          <Download aria-hidden="true" />
          {exporting ? "Exporting…" : "Export all bookmarks"}
        </Button>
      ) : null}
      <BookmarkFilters value={filters} options={options} onChange={setFilters} onClear={() => setFilters(NO_FILTERS)} />
      {/* The pen's divider under the filters (Divider, 1px, parchment rule), before the rows or the no-match text. */}
      <div aria-hidden="true" className="h-px w-full bg-parchment-rule" />
      {visible.length === 0 ? (
        <p className="text-sm text-parchment-muted-ink">No bookmarks match these filters.</p>
      ) : (
        <ul className="flex flex-col gap-[14px]">
          {visible.map((b) => (
            <li key={b.id}>
              <BookmarkRow bookmark={b} selected={b.id === selectedId} onSelect={onSelect} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )

  const detailFor = (b: Bookmark) => (
    <BookmarkDetail
      key={b.id}
      bookmark={b}
      layout={layout}
      fullTitleShown={fullTitleShown}
      onStatusChange={(status) => onStatusChange(b.id, status)}
      onAddNote={(text) => onAddNote(b.id, text)}
      onDeleteNote={(noteId) => onDeleteNote(b.id, noteId)}
      onRemove={onRemove}
      onOpenBookmark={onOpenBookmark}
    />
  )

  if (layout === "stack") {
    // On phone the masthead above the page carries the back link ("Bookmarks"), the title and the metadata.
    return selected ? <div className="flex flex-col">{detailFor(selected)}</div> : list
  }

  return (
    <div className="grid grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[356px_minmax(0,1fr)]">
      {list}
      <div className="min-w-0 border-l border-parchment-rule pt-[18px] pr-6 pb-8 pl-4 xl:pr-10 xl:pl-6">
        {selected ? (
          detailFor(selected)
        ) : (
          <p className="text-sm text-parchment-muted-ink">Select a bookmark to see its details and notes.</p>
        )}
      </div>
    </div>
  )
}
