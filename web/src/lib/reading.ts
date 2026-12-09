// Maps a saved or fresh reading onto the result cards of the reading pane.
import type { ReadingResult } from "@/components/design/reading-result"
import type { Candidate, ReadingRun } from "@/lib/api"
import { safeHref } from "@/lib/safe-href"

// The access label the server sends for open records (see the pipeline search).
export const OPEN_ACCESS = "open access"

export function accessText(label: string): string {
  return label === OPEN_ACCESS ? "Open access (follow the link to the free copy)" : "Publisher page (check your access)"
}

export function resultsFrom(reading: ReadingRun, isSaved: (candidate: Candidate) => boolean): ReadingResult[] {
  return reading.selected.map(({ item, why, alsoSurfacedFor }) => ({
    id: item.id,
    title: item.title,
    href: safeHref(item.url),
    kind: item.type,
    authors: item.authors ? item.authors.split(", ") : [],
    year: Number(item.year) || undefined,
    venue: item.venue || undefined,
    citedBy: item.citations ?? undefined,
    reason: why,
    openAccess: item.accessLabel === OPEN_ACCESS,
    alsoSurfacedFor,
    saved: isSaved(item),
  }))
}

// The Royal Holloway LibrarySearch search for a claim, as REQUIREMENTS.md specifies.
export function libraryHref(terms: string): string {
  const query = encodeURIComponent(`any,contains,${terms}`)
  return `https://librarysearch.royalholloway.ac.uk/discovery/search?query=${query}&tab=Everything&search_scope=MyInst_and_CI&vid=44ROY_INST:44ROY_VU2&offset=0`
}
