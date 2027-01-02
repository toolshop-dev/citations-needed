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

/** "412 citations", or nothing when the count was not kept. One is "1 citation". */
export function citationsLabel(count: number | null): string | undefined {
  if (count === null) return undefined
  return count === 1 ? "1 citation" : `${count} citations`
}

/**
 * The work's type, authors, year, venue and citations, joined with dots, as the bookmark detail shows them (the pen's
 * "Work metadata" line). Empty parts are left out, so a bookmark saved before the type and count were kept shows none.
 */
export function bookmarkMetadata(b: Pick<Bookmark, "workType" | "authors" | "year" | "venue" | "citations">): string {
  return [b.workType, b.authors, b.year, b.venue, citationsLabel(b.citations)].filter(Boolean).join(" · ")
}

// The most authors shown before "et al.". The reading list's result line uses the same count cap.
export const MAX_SHOWN_AUTHORS = 4
// The most characters of author names shown before "et al.", about two lines at 13px on a phone. Long names can make four
// names too long for that, so the list is also cut by length. The first name is always shown.
export const MAX_SHOWN_AUTHOR_CHARS = 80

/** The author string cut to its first few names and "et al.", when it has more. The server joins the names with ", ". */
export function shortAuthors(authors: string): string {
  const names = authors.split(", ")
  const shown: string[] = []
  for (const name of names) {
    if (shown.length === MAX_SHOWN_AUTHORS) break
    if (shown.length > 0 && [...shown, name].join(", ").length > MAX_SHOWN_AUTHOR_CHARS) break
    shown.push(name)
  }
  if (shown.length === names.length) return authors
  return `${shown.join(", ")} et al.`
}

/**
 * The phone masthead's metadata, in the pen's order: type, authors, year, venue, citations (the pen's phone masthead
 * line, 13 px). The author part is cut short to "et al." when it is long, as the masthead is sticky and must not grow
 * too tall. The type, year, venue and count are never cut, so they stay visible. The full author list is in the detail
 * when it was cut (see BookmarkDetail). Empty parts are left out.
 */
export function mastheadMetadata(b: Pick<Bookmark, "workType" | "authors" | "year" | "venue" | "citations">): string {
  return [b.workType, shortAuthors(b.authors), b.year, b.venue, citationsLabel(b.citations)].filter(Boolean).join(" · ")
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
    workType: row.type ?? null,
    citations: row.citations ?? null,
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
