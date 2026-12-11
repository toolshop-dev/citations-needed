import { readFileSync } from "node:fs"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { BookmarkDetail } from "@/components/design/bookmark-detail"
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

describe("BookmarkDetail type", () => {
  it("sets small section labels in 13 px bold", () => {
    renderDetail()
    for (const label of ["Bookmarked for:", "Passages", "Used in", "Status"]) {
      const el = screen.queryByRole("heading", { name: label }) ?? screen.queryByText(label)
      if (el === null) continue // "Used in" only appears when the bookmark has a work id
      expect(el.className, label).toContain("text-[13px]")
      expect(el.className, label).toContain("font-bold")
    }
    expect(screen.getByRole("heading", { name: "Bookmarked for:" }).className).toContain("text-[13px]")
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
  it("underlines the title link statically", () => {
    renderDetail()
    const title = screen.getByRole("link", { name: BOOKMARK_FIXTURE.title })
    expect(title.classList).toContain("underline")
    expect(title.classList).toContain("underline-offset-2")
  })

  it("uses no font-serif class in the file", () => {
    expect(source).not.toContain("font-serif")
  })
})
