// One complete bookmark, shared by the component tests and the stories.
import type { Bookmark } from "@/types/bookmarks"

export const BOOKMARK_FIXTURE: Bookmark = {
  id: "bm-1",
  title: "Pilot schemes in three cities: cost and uptake",
  url: "https://example.org/records/pilot-schemes",
  authors: "A. Rivera, K. Osei",
  year: "2024",
  venue: "Journal of Public Policy",
  workType: "Journal article",
  citations: 412,
  access: "open access",
  abstract:
    "This trial compared costs across three pilot councils over two years. Councils that ran the scheme spent less per household, though uptake varied by district. The authors note the sample was small and self-selected.",
  claimText: "Pilot schemes reduced costs for councils",
  argumentTitle: "Policy reform",
  savedAt: "2026-11-03T09:12:00Z",
  evidenceType: "statistic",
  status: "To read",
  notes: [{ id: "n1", text: "Check the sample size.", savedAt: "2026-11-03T10:00:00Z" }],
  provenance: {
    why: "Matches the claim on council costs and reports a controlled comparison.",
    claimPath: ["Policy reform", "Costs", "Pilot schemes reduced costs for councils"],
    evidence: "statistic",
    recency: "recent",
    gapNote: "No study outside England was found.",
    subClaims: ["Costs fell in year one", "Uptake varied by district"],
    queries: ["council pilot costs", "household waste pilot trial"],
    candidates: [
      { id: "k1", title: "Pilot schemes in three cities: cost and uptake", openalexId: "W1", chosen: true },
      { id: "k2", title: "A review of local waste schemes", openalexId: "W2", chosen: false },
    ],
    models: {
      plan: { model: "anthropic:claude-haiku-5-5", effort: "low" },
      select: { model: "anthropic:claude-haiku-5-5", effort: "medium" },
    },
    argumentText: "Councils that ran pilot schemes reduced their costs.",
    savedAt: "2026-11-03T09:12:00Z",
  },
  crossReferences: {
    surfacedFor: [
      { claimId: "claim-2", text: "Pilot schemes reduced costs for councils", selected: true, current: true },
      { claimId: "claim-5", text: "Uptake depends on local engagement", selected: false, current: false },
    ],
    otherBookmarks: [{ id: "bm-9", claimText: "Savings lasted beyond year one" }],
  },
}

// A second bookmark of the same work, for list and filter tests.
export const BOOKMARK_SECOND: Bookmark = {
  ...BOOKMARK_FIXTURE,
  id: "bm-9",
  title: "Follow-up cost analysis",
  authors: "K. Osei",
  year: "2025",
  evidenceType: "none",
  claimText: "Savings lasted beyond year one",
  status: "Read",
  notes: [],
  crossReferences: null,
}

export const BOOKMARK_LIST: Bookmark[] = [BOOKMARK_FIXTURE, BOOKMARK_SECOND]
