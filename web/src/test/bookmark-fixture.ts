// One complete bookmark, shared by the component tests and the stories.
import type { Bookmark } from "@/types/bookmarks"

export const BOOKMARK_FIXTURE: Bookmark = {
  id: "bm-1",
  title: "Pilot schemes in three cities: cost and uptake",
  url: "https://example.org/records/pilot-schemes",
  authors: "A. Rivera, K. Osei",
  year: 2024,
  access: "Open access",
  evidenceType: "Trial",
  savedAt: "2026-11-03T09:12:00Z",
  argumentId: "arg-1",
  argumentTitle: "Policy reform",
  claimId: "claim-2",
  claimText: "Pilot schemes reduced costs for councils",
  abstract:
    "This trial compared costs across three pilot councils over two years. Councils that ran the scheme spent less per household, though uptake varied by district. The authors note the sample was small and self-selected.",
  status: "To read",
  notes: [
    { id: "n1", text: "Check the sample size.", savedAt: "2026-11-03T10:00:00Z" },
  ],
  provenance: {
    whyRecommended: "Matches the claim on council costs and reports a controlled comparison.",
    claimPath: ["Policy reform", "Costs", "Pilot schemes reduced costs for councils"],
    evidenceType: "Trial, published 2024",
    recency: "Within two years",
    gapNote: "No study outside England was found.",
    subClaims: ["Costs fell in year one", "Uptake varied by district"],
    searchQueries: ["council pilot costs", "household waste pilot trial"],
    candidates: [
      { title: "Pilot schemes in three cities: cost and uptake", chosen: true },
      { title: "A review of local waste schemes", chosen: false },
    ],
    models: "Structuring low, Search planning low, Selection medium",
    savedAt: "2026-11-03T09:12:00Z",
    argumentAsWritten: "Councils that ran pilot schemes reduced their costs.",
    crossReferences: {
      surfacedFor: [
        { claimId: "claim-2", text: "Pilot schemes reduced costs for councils", selected: true },
        { claimId: "claim-5", text: "Uptake depends on local engagement", selected: false },
      ],
      otherBookmarks: [{ id: "bm-9", title: "Follow-up cost analysis", claimText: "Savings lasted beyond year one" }],
    },
  },
}

// A second bookmark of the same work, for list and filter tests.
export const BOOKMARK_SECOND: Bookmark = {
  ...BOOKMARK_FIXTURE,
  id: "bm-9",
  title: "Follow-up cost analysis",
  authors: "K. Osei",
  year: 2025,
  evidenceType: "Review",
  claimId: "claim-7",
  claimText: "Savings lasted beyond year one",
  status: "Read",
  notes: [],
}

export const BOOKMARK_LIST: Bookmark[] = [BOOKMARK_FIXTURE, BOOKMARK_SECOND]
