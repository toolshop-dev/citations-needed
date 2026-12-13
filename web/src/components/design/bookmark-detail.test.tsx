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
  it("draws a divider under the header", () => {
    renderDetail()
    const header = screen.getByRole("link", { name: BOOKMARK_FIXTURE.title }).closest("header") as HTMLElement
    expect(header.nextElementSibling?.className).toContain("border-b")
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
