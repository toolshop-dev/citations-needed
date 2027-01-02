import { shortAuthors } from "@/lib/bookmark-view"
import { cn } from "@/lib/utils"
import type { Bookmark } from "@/types/bookmarks"

type BookmarkRowProps = {
  // The year is text from the saved snapshot, and may be empty when OpenAlex gave none.
  bookmark: Pick<Bookmark, "id" | "title" | "authors" | "claimText"> & { year: number | string }
  selected: boolean
  onSelect: (id: string) => void
}

export function BookmarkRow({ bookmark, selected, onSelect }: BookmarkRowProps) {
  return (
    <button
      type="button"
      aria-current={selected ? "true" : undefined}
      onClick={() => onSelect(bookmark.id)}
      className={cn(
        "flex w-full min-w-0 flex-col gap-1.5 rounded-[4px] p-3 text-left leading-[1.44] text-parchment-accent hover:bg-accent",
        // The selected row marks its left and bottom edges with the accent; the other edges have no line.
        selected
          ? "border-0 border-b border-l-[3px] border-parchment-accent bg-parchment-selected-wash"
          : "border border-parchment-rule bg-parchment-sheet"
      )}
    >
      <span className="text-sm font-semibold text-parchment-ink">{bookmark.title}</span>
      {/* The same cut as the phone masthead (shortAuthors), so a long list is bounded; the full list is in the detail. */}
      <span className="text-xs text-parchment-muted-ink">
        {[shortAuthors(bookmark.authors), bookmark.year].filter(Boolean).join(" · ")}
      </span>
      <span className="truncate text-[11px] text-parchment-claim-preview">{`For: ${bookmark.claimText}`}</span>
    </button>
  )
}
