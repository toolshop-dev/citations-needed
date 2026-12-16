import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { BookmarksView } from "@/components/design/bookmarks-view"
import { BookmarksPage } from "@/pages/BookmarksPage"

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

// Pen "Bookmarks masthead" (xiPHw desktop, BCwSg phone): the title, breadcrumbs, context line and bottom rule. The
// masthead is on the page, so these render the page.
const CONTEXT = "Revisit saved works and the claims they’re linked to."

function renderMasthead() {
  render(<BookmarksPage id={null} bookmarks={[]} status="ready" onChanged={vi.fn()} />)
}

describe("pen: Bookmarks masthead", () => {
  it("sets the title in Source Serif 500, 30 px on phone and 38 px on desktop", () => {
    renderMasthead()
    const title = screen.getByRole("heading", { level: 1, name: "Bookmarks" })
    expect(title.className).toContain("font-medium")
    expect(title.className).toContain("text-[30px]")
    expect(title.className).toContain("md:text-[38px]")
  })

  it("shows the breadcrumbs Workspace, then Bookmarks", () => {
    renderMasthead()
    const crumbs = screen.getByRole("navigation", { name: "Breadcrumb" })
    expect(crumbs.textContent).toBe("WorkspaceBookmarks")
  })

  it("sets the context line at 13 px on phone and 14 px on desktop", () => {
    renderMasthead()
    const context = screen.getByText(CONTEXT)
    expect(context.className).toContain("text-[13px]")
    expect(context.className).toContain("md:text-[14px]")
  })

  it("draws a 1 px rule under the masthead", () => {
    renderMasthead()
    const masthead = screen.getByRole("heading", { level: 1, name: "Bookmarks" }).parentElement
    expect(masthead?.className).toContain("border-b")
    expect(masthead?.className).toContain("border-parchment-rule")
  })
})

// Two saved works for the split layout: the list and the detail beside it.
const TWO_BOOKMARKS = [
  { id: "b1", title: "Ferry study", url: "https://example.org/b1", authors: "A. One", year: 2021, claimText: "Ferries emit less", access: "open access", abstract: "", notes: [], provenance: null, crossReferences: null, status: "To read", argumentTitle: "Transport", evidenceType: "statistic", savedAt: "2026-11-03T09:12:00Z" },
  { id: "b2", title: "Bus lanes", url: "https://example.org/b2", authors: "B. Two", year: 2020, claimText: "Bus lanes speed buses", access: "closed", abstract: "", notes: [], provenance: null, crossReferences: null, status: "Read", argumentTitle: "Transport", evidenceType: "source", savedAt: "2026-11-04T09:12:00Z" },
] as unknown as Parameters<typeof BookmarksView>[0]["bookmarks"]

function renderSplit(selectedId: string | null) {
  render(
    <BookmarksView
      bookmarks={TWO_BOOKMARKS}
      layout="split"
      selectedId={selectedId}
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

const tokensOf = (el: HTMLElement) => el.className.split(/\s+/)

describe("pen: Bookmarks · desktop list column", () => {
  it("the list column is 356 px and the list has the pen's padding 18/16/32/40 and gap 14", () => {
    renderSplit("b1")
    const list = screen.getByRole("region", { name: "Bookmarks" })
    expect(list.parentElement?.className).toContain("grid-cols-[356px_minmax(0,1fr)]")
    expect(tokensOf(list)).toEqual(expect.arrayContaining(["pt-[18px]", "pr-4", "pb-8", "pl-10", "gap-[14px]"]))
    expect(tokensOf(screen.getByRole("list"))).toContain("gap-[14px]")
  })

  it("the detail has a 1 px left rule and the pen's padding 18/40/32/24", () => {
    renderSplit("b1")
    const detail = screen.getByRole("article").parentElement as HTMLElement
    expect(tokensOf(detail)).toEqual(expect.arrayContaining(["border-l", "border-parchment-rule", "pt-[18px]", "pr-10", "pb-8", "pl-6"]))
  })
})
