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
        "flex w-full min-w-0 flex-col gap-1 rounded-[var(--radius)] border border-border bg-card px-3 py-2.5 text-left text-parchment-accent hover:bg-accent",
        selected && "border-parchment-accent bg-parchment-selected-wash"
      )}
    >
      <span className={cn("text-sm font-semibold", selected && "text-parchment-ink")}>{bookmark.title}</span>
      <span className="text-xs text-parchment-muted-ink">
        {[bookmark.authors, bookmark.year].filter(Boolean).join(" · ")}
      </span>
      <span className="truncate text-[11px] text-parchment-claim-preview">{`For: ${bookmark.claimText}`}</span>
    </button>
  )
}
