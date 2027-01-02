// Maps the server's bookmark JSON onto the view type the bookmark screens use.
import type { ReadingStatus } from "@/components/design/reading-status"
import type { BookmarkDetailRecord, BookmarkRecord, ServerBookmarkStatus } from "@/lib/api"
import type { Bookmark } from "@/types/bookmarks"

export const STATUS_LABEL: Record<ServerBookmarkStatus, ReadingStatus> = {
  to_read: "To read",
  read: "Read",
  used: "Used",
  rejected: "Rejected",
}

export const STATUS_VALUE: Record<ReadingStatus, ServerBookmarkStatus> = {
  "To read": "to_read",
  Read: "read",
  Used: "used",
  Rejected: "rejected",
}

/** Authors, year and venue, joined with dots, as the bookmark screens show them. Empty parts are left out. */
export function bookmarkMetadata(b: Pick<Bookmark, "authors" | "year" | "venue">): string {
  return [b.authors, b.year, b.venue].filter(Boolean).join(" · ")
}

export function toBookmark(row: BookmarkRecord, detail?: BookmarkDetailRecord): Bookmark {
  return {
    id: row.id,
    workId: row.workId,
    title: row.title,
    url: row.url,
    authors: row.authors,
    year: row.year,
    venue: row.venue,
    access: row.access,
    abstract: row.abstract || null,
    claimText: row.claimText,
    argumentTitle: row.argumentTitle,
    savedAt: row.createdAt,
    evidenceType: row.provenance?.evidence ?? null,
    status: STATUS_LABEL[row.status],
    argumentId: detail?.argumentId ?? null,
    passages: detail?.passages ?? [],
    notes: detail?.notes ?? [],
    provenance: row.provenance,
    crossReferences: detail?.crossReferences ?? null,
  }
}
