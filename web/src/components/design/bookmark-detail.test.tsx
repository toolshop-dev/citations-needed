import { readFileSync } from "node:fs"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { BookmarkDetail } from "@/components/design/bookmark-detail"
import { accessText } from "@/lib/reading"
import { BOOKMARK_FIXTURE } from "@/test/bookmark-fixture"

afterEach(() => cleanup())

const source = readFileSync(`${process.cwd()}/src/components/design/bookmark-detail.tsx`, "utf8")

function renderDetail() {
  return render(
    <BookmarkDetail
      bookmark={{ ...BOOKMARK_FIXTURE, passages: [] }}
      onStatusChange={vi.fn()}
      onAddNote={vi.fn()}
      onDeleteNote={vi.fn()}
      onRemove={vi.fn()}
      onOpenBookmark={vi.fn()}
    />,
  )
}

describe("BookmarkDetail pen values", () => {
  it("draws a 1 px rule in the rule colour after the access line, and between the sections that follow", () => {
    renderDetail()
    const access = screen.getByText(accessText(BOOKMARK_FIXTURE.access))
    const rule = access.nextElementSibling as HTMLElement
    expect(rule.className).toContain("h-px")
    expect(rule.className).toContain("bg-parchment-rule")
    const rules = Array.from(screen.getByRole("article").querySelectorAll("div[aria-hidden='true']")).filter((el) =>
      el.className.includes("h-px"),
    )
    // After the access line, status, abstract, notes and provenance: the pen's five rules.
    expect(rules).toHaveLength(5)
  })

  it("shows the label, the title and the metadata on the split layout", () => {
    renderDetail()
    expect(screen.getByText("SAVED READING")).toBeTruthy()
    expect(screen.getByRole("link", { name: BOOKMARK_FIXTURE.title })).toBeTruthy()
    expect(
      screen.getByText(
        `${BOOKMARK_FIXTURE.workType} · ${BOOKMARK_FIXTURE.authors} · ${BOOKMARK_FIXTURE.year} · ${BOOKMARK_FIXTURE.venue} · ${BOOKMARK_FIXTURE.citations} citations`,
      ),
    ).toBeTruthy()
  })

  it("shows no type or count on a bookmark saved before they were kept, with no blank separator", () => {
    render(
      <BookmarkDetail
        bookmark={{ ...BOOKMARK_FIXTURE, passages: [], workType: null, citations: null }}
        onStatusChange={vi.fn()}
        onAddNote={vi.fn()}
        onDeleteNote={vi.fn()}
        onRemove={vi.fn()}
        onOpenBookmark={vi.fn()}
      />,
    )
    expect(screen.getByText(`${BOOKMARK_FIXTURE.authors} · ${BOOKMARK_FIXTURE.year} · ${BOOKMARK_FIXTURE.venue}`)).toBeTruthy()
    expect(screen.queryByText(/citation/)).toBeNull()
  })

  // The list rows cut a long author list; the split detail keeps the full list.
  it("keeps the full author list on the split layout when the list is long", () => {
    const many = "A. One, B. Two, C. Three, D. Four, E. Five, F. Six, G. Seven"
    render(
      <BookmarkDetail
        bookmark={{ ...BOOKMARK_FIXTURE, authors: many, passages: [] }}
        onStatusChange={vi.fn()}
        onAddNote={vi.fn()}
        onDeleteNote={vi.fn()}
        onRemove={vi.fn()}
        onOpenBookmark={vi.fn()}
      />,
    )
    expect(
      screen.getByText(
        `${BOOKMARK_FIXTURE.workType} · ${many} · ${BOOKMARK_FIXTURE.year} · ${BOOKMARK_FIXTURE.venue} · ${BOOKMARK_FIXTURE.citations} citations`,
      ),
    ).toBeTruthy()
  })

  it("sets the claim text in 16 px ink", () => {
    renderDetail()
    const claim = screen.getByText(BOOKMARK_FIXTURE.claimText)
    expect(claim.className).toContain("text-base")
    expect(claim.className).toContain("text-parchment-ink")
  })

  it("sets the access line in positive ink", () => {
    renderDetail()
    const access = screen.getByText(accessText(BOOKMARK_FIXTURE.access))
    expect(access.className).toContain("text-parchment-positive-ink")
  })

  it("shows no Passages, Used in or Link passage section, even when the bookmark has them", () => {
    render(
      <BookmarkDetail
        bookmark={{
          ...BOOKMARK_FIXTURE,
          workId: 7,
          passages: [{ id: "9", start: 0, end: 6, quote: "Passage quote zeta", status: "found" }],
        }}
        onStatusChange={vi.fn()}
        onAddNote={vi.fn()}
        onDeleteNote={vi.fn()}
        onRemove={vi.fn()}
        onOpenBookmark={vi.fn()}
      />,
    )
    expect(screen.queryByText("Passages")).toBeNull()
    expect(screen.queryByText("Passage quote zeta")).toBeNull()
    expect(screen.queryByText("Used in")).toBeNull()
    expect(screen.queryByRole("link", { name: "Every use of this work" })).toBeNull()
    expect(screen.queryByRole("combobox", { name: "Passage to link" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Link passage" })).toBeNull()
  })
})

describe("BookmarkDetail type", () => {
  it("sets small section labels in 13 px bold", () => {
    renderDetail()
    for (const label of ["Bookmarked for:", "Status"]) {
      const el = screen.getByRole("heading", { name: label })
      expect(el.className, label).toContain("text-[13px]")
      expect(el.className, label).toContain("font-bold")
    }
  })

  it("sets Abstract and Notes headings in 16 px bold ink", () => {
    renderDetail()
    for (const label of ["Abstract", "Notes"]) {
      const el = screen.getByRole("heading", { name: label })
      expect(el.className, label).toContain("text-base")
      expect(el.className, label).toContain("font-bold")
      expect(el.className, label).toContain("text-parchment-ink")
    }
  })

  // Deliberate deviation from the pen: a link must not rely on colour alone (WCAG 1.4.1), so the underline is static.
  it("does not underline the title link (pen)", () => {
    renderDetail()
    const title = screen.getByRole("link", { name: BOOKMARK_FIXTURE.title })
    expect(title.classList).not.toContain("underline")
  })

  it("uses no font-serif class in the file", () => {
    expect(source).not.toContain("font-serif")
  })
})
