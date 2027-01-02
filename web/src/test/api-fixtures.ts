// Response bodies in the shape the server sends. Shared by the page tests.
export const ARGUMENT_ROWS = [
  {
    id: 7,
    title: "Coffee improves focus",
    claimCount: 3,
    flaggedCount: 2,
    bookmarkCount: 1,
    updatedAt: "2026-12-08T10:00:00.000Z",
  },
  { id: 8, title: "Cities should build more housing", claimCount: 0, flaggedCount: 0, bookmarkCount: 0, updatedAt: "2026-12-01T10:00:00.000Z" },
]

export const CANDIDATE_A = {
  id: "k1",
  type: "article",
  title: "Caffeine and attention",
  authors: "A. Rivera, K. Osei",
  year: "2024",
  venue: "Journal of Trials",
  citations: 12,
  abstract: "An abstract of the study.",
  url: "https://example.org/W1",
  doi: "10.1000/W1",
  accessLabel: "open access",
  openalexId: "W1",
}

export const CANDIDATE_B = {
  ...CANDIDATE_A,
  id: "k2",
  title: "Second study",
  authors: "K. Osei",
  year: "2019",
  venue: "",
  citations: null,
  url: "https://example.org/W2",
  accessLabel: "publisher page (check your access)",
  openalexId: "W2",
}

export function readingFixture(overrides: Record<string, unknown> = {}) {
  return {
    runId: 41,
    queries: ["caffeine attention"],
    candidates: [CANDIDATE_A, CANDIDATE_B],
    selected: [
      { item: CANDIDATE_A, why: "reports the effect", alsoSurfacedFor: [] },
      { item: CANDIDATE_B, why: "a later review", alsoSurfacedFor: [] },
    ],
    fallbackSearches: ["caffeine attention trial"],
    // Where the plan and select replies came from: the plan from the cache, the select a fresh call.
    stages: {
      plan: { cached: true, calledAt: "2026-12-08T10:00:00.000Z" },
      select: { cached: false, calledAt: "2026-12-09T09:30:00.000Z" },
    },
    ...overrides,
  }
}

export const BOOKMARK_ROWS = [
  {
    id: 2,
    runId: 41,
    createdAt: "2026-12-05T09:00:00.000Z",
    title: "Caffeine and attention",
    url: "https://example.org/W1",
    authors: "A. Rivera, K. Osei",
    year: "2024",
    venue: "Journal of Trials",
    type: "Journal article",
    citations: 12,
    access: "open access",
    abstract: "An abstract of the study.",
    doi: "10.1000/W1",
    openalexId: "W1",
    claimText: "Caffeine blocks adenosine.",
    argumentTitle: "Coffee improves focus",
    status: "to_read" as const,
    provenance: null,
  },
  {
    id: 1,
    runId: 40,
    createdAt: "2026-12-01T09:00:00.000Z",
    title: "Second study",
    url: "https://example.org/W2",
    authors: "K. Osei",
    year: "",
    venue: "",
    // A bookmark saved before the type and count were kept: neither is shown.
    type: null,
    citations: null,
    access: "publisher page (check your access)",
    abstract: "",
    doi: null,
    openalexId: "W2",
    claimText: "Tea is calming.",
    argumentTitle: "Tea",
    status: "to_read" as const,
    provenance: null,
  },
]
