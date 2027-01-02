import { describe, expect, it } from "vitest"
import type { BookmarkRecord } from "@/lib/api"
import { bookmarkMetadata, citationsLabel, mastheadMetadata, shortAuthors, toBookmark, MAX_SHOWN_AUTHOR_CHARS, MAX_SHOWN_AUTHORS } from "@/lib/bookmark-view"
import { BOOKMARK_FIXTURE } from "@/test/bookmark-fixture"

const MANY = "A. One, B. Two, C. Three, D. Four, E. Five, F. Six, G. Seven"

// The detail's metadata line, as the pen's Work metadata line shows it: type, authors, year, venue, citations.
describe("bookmarkMetadata", () => {
  it("joins the type, authors, year, venue and citations with dots, in the pen's order", () => {
    expect(bookmarkMetadata(BOOKMARK_FIXTURE)).toBe("Journal article · A. Rivera, K. Osei · 2024 · Journal of Public Policy · 412 citations")
  })

  it("leaves out a type, count or venue that was not kept, with no blank separator", () => {
    expect(bookmarkMetadata({ ...BOOKMARK_FIXTURE, workType: null, citations: null })).toBe("A. Rivera, K. Osei · 2024 · Journal of Public Policy")
    expect(bookmarkMetadata({ ...BOOKMARK_FIXTURE, workType: "", citations: null, venue: "" })).toBe("A. Rivera, K. Osei · 2024")
  })

  it("shows a zero count as a count, and a single citation in the singular", () => {
    expect(bookmarkMetadata({ ...BOOKMARK_FIXTURE, citations: 0 })).toMatch(/ · 0 citations$/)
    expect(bookmarkMetadata({ ...BOOKMARK_FIXTURE, citations: 1 })).toMatch(/ · 1 citation$/)
  })

  it("leaves the phone masthead's metadata as type, authors, year, venue and citations, in the pen's order", () => {
    expect(mastheadMetadata(BOOKMARK_FIXTURE)).toBe("Journal article · A. Rivera, K. Osei · 2024 · Journal of Public Policy · 412 citations")
  })
})

describe("citationsLabel", () => {
  it("is undefined when no count was kept", () => {
    expect(citationsLabel(null)).toBeUndefined()
  })
})

// A row as GET /api/bookmarks sends it. A bookmark saved before the type and count were kept has no key for either.
const SAVED_ROW: BookmarkRecord = {
  id: "2",
  runId: 41,
  openalexId: "W1",
  title: "Caffeine and attention",
  url: "https://example.org/W1",
  authors: "A. Rivera",
  year: "2024",
  venue: "Journal of Trials",
  type: "Journal article",
  citations: 12,
  access: "open access",
  abstract: "",
  doi: null,
  claimText: "Caffeine blocks adenosine.",
  argumentTitle: "Coffee improves focus",
  createdAt: "2026-12-05T09:00:00.000Z",
  status: "to_read",
  provenance: null,
}

describe("toBookmark: the type and count", () => {
  it("carries the type and count of a row that has them", () => {
    const b = toBookmark(SAVED_ROW)
    expect(b.workType).toBe("Journal article")
    expect(b.citations).toBe(12)
  })

  it("reads a row with no type or count key as none, so nothing is shown for it", () => {
    const { type: _type, citations: _citations, ...older } = SAVED_ROW
    const b = toBookmark(older as BookmarkRecord)
    expect(b.workType).toBeNull()
    expect(b.citations).toBeNull()
    expect(bookmarkMetadata(b)).toBe("A. Rivera · 2024 · Journal of Trials")
  })
})

describe("shortAuthors", () => {
  it("leaves a list within the cap as it is", () => {
    expect(shortAuthors("A. Rivera, K. Osei")).toBe("A. Rivera, K. Osei")
  })

  it("keeps the first names up to the cap, then adds et al.", () => {
    expect(MAX_SHOWN_AUTHORS).toBe(4)
    expect(shortAuthors(MANY)).toBe("A. One, B. Two, C. Three, D. Four et al.")
  })

  it("leaves a list of exactly the cap as it is, with no et al.", () => {
    expect(shortAuthors("A. One, B. Two, C. Three, D. Four")).toBe("A. One, B. Two, C. Three, D. Four")
  })
})

// The masthead is sticky, so a long author list must not fill the header: the year and venue stay visible after the cut.
describe("mastheadMetadata", () => {
  it("cuts a long author list and keeps the type, year, venue and count", () => {
    const text = mastheadMetadata({ ...BOOKMARK_FIXTURE, authors: MANY })
    expect(text).toBe(
      `${BOOKMARK_FIXTURE.workType} · A. One, B. Two, C. Three, D. Four et al. · ${BOOKMARK_FIXTURE.year} · ${BOOKMARK_FIXTURE.venue} · ${BOOKMARK_FIXTURE.citations} citations`,
    )
    expect(text).not.toContain("G. Seven")
  })

  it("is the same as the full metadata when the list is short", () => {
    expect(mastheadMetadata(BOOKMARK_FIXTURE)).toBe(bookmarkMetadata(BOOKMARK_FIXTURE))
  })
})

// Long names can make four names too long for two lines, so the author part is also cut by length, and the first name is
// always shown.
describe("shortAuthors: the length cap", () => {
  const A = "Alexandra Hernandez-Castellano"
  const B = "Bartholomew Fitzgerald-Montgomery"
  const C = "Constantina Papadopoulou-Eriksen"

  it("cuts by length when the names would run past the cap, and adds et al.", () => {
    expect(shortAuthors([A, B, C].join(", "))).toBe(`${A}, ${B} et al.`)
  })

  it("always shows the first name, even when it is longer than the cap", () => {
    const huge = "X".repeat(MAX_SHOWN_AUTHOR_CHARS + 10)
    expect(shortAuthors(`${huge}, ${B}`)).toBe(`${huge} et al.`)
  })

  it("keeps the type, year, venue and count in the masthead metadata when the author part is cut", () => {
    const text = mastheadMetadata({ ...BOOKMARK_FIXTURE, authors: [A, B, C].join(", ") })
    expect(text).toBe(
      `${BOOKMARK_FIXTURE.workType} · ${A}, ${B} et al. · ${BOOKMARK_FIXTURE.year} · ${BOOKMARK_FIXTURE.venue} · ${BOOKMARK_FIXTURE.citations} citations`,
    )
  })

  // Four long names, a long venue and a count: nothing may be dropped, and no blank separator may show for a missing part.
  it("keeps every part of long data, and leaves out a type and count that were not kept", () => {
    const long = {
      ...BOOKMARK_FIXTURE,
      authors: "Alexandra Hernandez-Castellano, Bartholomew Fitzgerald-Montgomery, Constantina Papadopoulou-Eriksen, Dmitri Okonkwo-Lindqvist",
      venue: "Journal of Economic Perspectives: A Quarterly Review of Policy, Markets and Public Economics",
    }
    const text = mastheadMetadata(long)
    expect(text).toContain(`${BOOKMARK_FIXTURE.workType} · `)
    expect(text).toContain(" et al. · 2024 · Journal of Economic Perspectives: A Quarterly Review of Policy, Markets and Public Economics · 412 citations")
    expect(text).not.toContain("·  ")
    expect(text).not.toContain("Dmitri")
    expect(mastheadMetadata({ ...long, workType: null, citations: null })).toBe(
      "Alexandra Hernandez-Castellano, Bartholomew Fitzgerald-Montgomery et al. · 2024 · Journal of Economic Perspectives: A Quarterly Review of Policy, Markets and Public Economics",
    )
  })
})
