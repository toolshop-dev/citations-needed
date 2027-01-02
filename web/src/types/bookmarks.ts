// The bookmark as the screens show it, aligned with the server's bookmark JSON (server/src/arguments/routes.ts).
// Status is the label the control shows; the adapter in lib/bookmark-view.ts maps the server's value to it.
import type { ReadingStatus } from "@/components/design/reading-status"

export type Note = {
  id: string
  text: string
  // ISO 8601 date-time, so string order is time order.
  savedAt: string
}

export type SurfacedClaim = {
  claimId: string
  text: string
  selected: boolean
  // True for the claim of the bookmark being shown.
  current: boolean
}

export type OtherBookmark = {
  id: string
  claimText: string
}

export type CrossReference = {
  surfacedFor: SurfacedClaim[]
  otherBookmarks: OtherBookmark[]
}

export type Candidate = {
  id: string
  title: string
  openalexId: string
  chosen: boolean
}

export type StageUse = { model: string; effort: string } | null

// Saved with the bookmark when it was made. Bookmarks saved before provenance existed have none.
export type ProvenanceRecord = {
  why: string
  claimPath: string[]
  evidence: string | null
  recency: string | null
  gapNote: string
  // Null when the run was saved before sub-claims were recorded.
  subClaims: string[] | null
  queries: string[]
  candidates: Candidate[]
  models: { plan: StageUse; select: StageUse }
  argumentText: string
  savedAt: string
}

// A passage of the bookmark's argument that the owner linked to it, with the quote saved when it was linked.
export type Passage = {
  id: string
  start: number
  end: number
  quote: string
  status: "found" | "lost"
}

export type Bookmark = {
  id: string
  // The work the bookmark is of, when the server reported it.
  workId?: number
  // The argument the bookmark was found in; null when its run is gone. Absent until the detail has loaded.
  argumentId?: number | null
  // The passages linked to the bookmark. Absent until the detail has loaded.
  passages?: Passage[]
  title: string
  url: string
  authors: string
  // Text from the saved snapshot; empty when OpenAlex gave none.
  year: string
  // The journal or venue the work appeared in, from the saved snapshot; empty when none was given.
  venue: string
  // The work's type label, such as "Journal article"; null when none was kept.
  workType: string | null
  // The OpenAlex citation count; null when none was kept. Zero is a count, and is shown.
  citations: number | null
  access: string
  // Null when the record has no abstract.
  abstract: string | null
  claimText: string
  argumentTitle: string
  savedAt: string
  // The evidence type of the claim the bookmark was found for, or null when not recorded.
  evidenceType: string | null
  status: ReadingStatus
  notes: Note[]
  provenance: ProvenanceRecord | null
  // Null until the detail has loaded.
  crossReferences: CrossReference | null
}
