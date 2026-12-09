// Fixture types shared by the bookmark stories and components. Types only.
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
}

export type OtherBookmark = {
  id: string
  title: string
  claimText: string
}

export type CrossReference = {
  surfacedFor: SurfacedClaim[]
  otherBookmarks: OtherBookmark[]
}

export type Candidate = {
  title: string
  chosen: boolean
}

export type ProvenanceRecord = {
  whyRecommended: string
  claimPath: string[]
  evidenceType: string
  recency: string
  gapNote: string
  subClaims: string[]
  searchQueries: string[]
  candidates: Candidate[]
  models: string
  savedAt: string
  argumentAsWritten: string
  crossReferences: CrossReference
}

export type Bookmark = {
  id: string
  title: string
  url: string
  authors: string
  year: number
  access: string
  evidenceType: string
  savedAt: string
  argumentId: string
  argumentTitle: string
  claimId: string
  claimText: string
  abstract: string | null
  status: ReadingStatus
  notes: Note[]
  provenance: ProvenanceRecord
}
