import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { BookmarksView } from "@/components/design/bookmarks-view"

afterEach(() => cleanup())

// Pen "Bookmarks · empty · Phone" (TxIYW): one text, 14px, normal weight, muted ink.
const EMPTY_COPY = "No bookmarks yet. Open Find reading on a claim, then bookmark a result."

function renderEmpty() {
  render(
    <BookmarksView
      bookmarks={[]}
      layout="stack"
      selectedId={null}
      onSelect={vi.fn()}
      onBack={vi.fn()}
      onOpenBookmark={vi.fn()}
      onStatusChange={vi.fn()}
      onAddNote={vi.fn()}
      onDeleteNote={vi.fn()}
      onRemove={vi.fn()}
    />,
  )
}

describe("pen: Bookmarks · empty", () => {
  it("renders the pen's single empty-state text as one element with the pen's styling", () => {
    renderEmpty()
    const text = screen.getByText(EMPTY_COPY)
    expect(text.tagName).toBe("P")
    expect(text.className).toContain("text-sm")
    expect(text.className).toContain("text-parchment-muted-ink")
    expect(text.className).not.toContain("font-semibold")
    expect(text.className).not.toContain("text-parchment-accent")
  })

  it("does not split the copy into a separate heading line", () => {
    renderEmpty()
    expect(screen.queryByText("No bookmarks yet.")).toBeNull()
  })
})
