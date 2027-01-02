import { describe, expect, it } from "vitest"
import { mastheadMetadata, shortAuthors, MAX_SHOWN_AUTHOR_CHARS, MAX_SHOWN_AUTHORS } from "@/lib/bookmark-view"
import { BOOKMARK_FIXTURE } from "@/test/bookmark-fixture"

const MANY = "A. One, B. Two, C. Three, D. Four, E. Five, F. Six, G. Seven"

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
  it("cuts a long author list and keeps the year and venue", () => {
    const text = mastheadMetadata({ ...BOOKMARK_FIXTURE, authors: MANY })
    expect(text).toBe(`A. One, B. Two, C. Three, D. Four et al. · ${BOOKMARK_FIXTURE.year} · ${BOOKMARK_FIXTURE.venue}`)
    expect(text).not.toContain("G. Seven")
  })

  it("is the same as the full metadata when the list is short", () => {
    expect(mastheadMetadata(BOOKMARK_FIXTURE)).toBe(`${BOOKMARK_FIXTURE.authors} · ${BOOKMARK_FIXTURE.year} · ${BOOKMARK_FIXTURE.venue}`)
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

  it("keeps year and venue in the masthead metadata when the author part is cut", () => {
    const text = mastheadMetadata({ ...BOOKMARK_FIXTURE, authors: [A, B, C].join(", ") })
    expect(text).toBe(`${A}, ${B} et al. · ${BOOKMARK_FIXTURE.year} · ${BOOKMARK_FIXTURE.venue}`)
  })
})
