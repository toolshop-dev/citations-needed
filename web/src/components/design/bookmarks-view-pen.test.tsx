import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { BookmarksView } from "@/components/design/bookmarks-view"
import { BookmarksPage } from "@/pages/BookmarksPage"
import { hashHref } from "@/lib/router"
import { BOOKMARK_ROWS } from "@/test/api-fixtures"

afterEach(() => cleanup())

// Pen "Bookmarks · empty" (frames w6Lip desktop, TxIYW phone; component z5EUm, refs y7nRxr phone and wGyTV desktop).
const EMPTY_HEADING = "No bookmarks yet"
const EMPTY_GUIDANCE = "Open a claim’s reading list and bookmark a result to save it here."
const OLD_EMPTY_COPY = "No bookmarks yet. Open Find reading on a claim, then bookmark a result."

function renderEmpty(layout: "split" | "stack" = "stack") {
  render(
    <BookmarksView
      bookmarks={[]}
      layout={layout}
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
  it("sets the heading 'No bookmarks yet' in Source Serif 4, 27 px on phone and 30 px from md up", () => {
    renderEmpty()
    const heading = screen.getByRole("heading", { level: 2, name: EMPTY_HEADING })
    expect(heading.className).toContain("font-heading")
    expect(heading.className).toContain("text-[27px]")
    expect(heading.className).toContain("md:text-[30px]")
  })

  it("sets the guidance in Inter 14 px, muted ink", () => {
    renderEmpty()
    const guidance = screen.getByText(EMPTY_GUIDANCE)
    expect(guidance.tagName).toBe("P")
    expect(guidance.className).toContain("font-sans")
    expect(guidance.className).toContain("text-[14px]")
    expect(guidance.className).toContain("text-parchment-muted-ink")
  })

  it("shows a bookmark icon in an icon tile", () => {
    renderEmpty()
    const tile = document.querySelector('[data-slot="empty-state-tile"]') as HTMLElement
    expect(tile).not.toBeNull()
    expect(tile.querySelector("svg")).not.toBeNull()
  })

  it("links 'Browse arguments' to the All arguments route", () => {
    renderEmpty()
    const action = screen.getByRole("link", { name: "Browse arguments" })
    expect(action.getAttribute("href")).toBe(hashHref("/arguments/all"))
    expect(action.getAttribute("href")).toBe("#/arguments/all")
  })

  it("no longer shows the old copy", () => {
    renderEmpty()
    expect(screen.queryByText(OLD_EMPTY_COPY)).toBeNull()
    expect(screen.queryByText(/Find reading/)).toBeNull()
  })

  it("shows the empty state in the split layout too", () => {
    renderEmpty("split")
    expect(screen.getByRole("heading", { level: 2, name: EMPTY_HEADING })).toBeTruthy()
    expect(screen.getByText(EMPTY_GUIDANCE)).toBeTruthy()
    expect(screen.getByRole("link", { name: "Browse arguments" }).getAttribute("href")).toBe("#/arguments/all")
  })
})

describe("populated: Bookmarks with rows", () => {
  it("renders the rows and no empty state in the stack layout", () => {
    render(
      <BookmarksView
        bookmarks={TWO_BOOKMARKS}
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
    expect(screen.getAllByRole("button", { name: /For:/ })).toHaveLength(2)
    expect(screen.queryByRole("heading", { name: EMPTY_HEADING })).toBeNull()
    expect(screen.queryByRole("link", { name: "Browse arguments" })).toBeNull()
  })

  it("renders the rows and no empty state in the split layout", () => {
    renderSplit(null)
    expect(screen.getAllByRole("button", { name: /For:/ })).toHaveLength(2)
    expect(screen.queryByRole("heading", { name: EMPTY_HEADING })).toBeNull()
    expect(screen.queryByRole("link", { name: "Browse arguments" })).toBeNull()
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
    expect(list.parentElement?.className).toContain("xl:grid-cols-[356px_minmax(0,1fr)]")
    expect(tokensOf(list)).toEqual(expect.arrayContaining(["pt-[18px]", "pr-4", "pb-8", "xl:pl-10", "gap-[14px]"]))
    expect(tokensOf(screen.getByRole("list"))).toContain("gap-[14px]")
  })

  it("the detail has a 1 px left rule and the pen's padding 18/40/32/24", () => {
    renderSplit("b1")
    const detail = screen.getByRole("article").parentElement as HTMLElement
    expect(tokensOf(detail)).toEqual(expect.arrayContaining(["border-l", "border-parchment-rule", "pt-[18px]", "xl:pr-10", "pb-8", "xl:pl-6"]))
  })
})

// Phone width for the page: matchMedia reports the phone query as matching.
function setPhone() {
  window.matchMedia = ((query: string) => ({
    matches: query.includes("max-width: 767px"),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

afterEach(() => {
  delete (window as { matchMedia?: unknown }).matchMedia
})

// The split is shown from md (768 px) up. At 768 the sidebar takes 248 px, so the split has 768 - 248 = 520 px. The list
// column is 260 px below xl so the detail keeps room for its text; xl (1280 px) takes the pen's 356 px. The list and detail
// padding narrow with it below xl (pl-6 / pl-4, pr-4 / pr-6) and take the pen's values at xl (pl-10, pr-10, pl-6).
// Arithmetic at 768 with the sidebar expanded: detail text = 520 - 260 (list) - 16 (detail pl-4) - 24 (detail pr-6) - 1 (rule) = 219 px.
describe("bookmarks split: list width and detail padding by breakpoint", () => {
  it("the list column is 260 px below xl and the pen's 356 px at xl", () => {
    renderSplit("b1")
    const grid = screen.getByRole("region", { name: "Bookmarks" }).parentElement as HTMLElement
    expect(tokensOf(grid)).toEqual(expect.arrayContaining(["grid-cols-[260px_minmax(0,1fr)]", "xl:grid-cols-[356px_minmax(0,1fr)]"]))
  })

  it("the list's left padding is 24 px below xl and the pen's 40 px at xl", () => {
    renderSplit("b1")
    const list = screen.getByRole("region", { name: "Bookmarks" })
    expect(tokensOf(list)).toEqual(expect.arrayContaining(["pl-6", "xl:pl-10"]))
  })

  it("the detail's padding is 16 left and 24 right below xl, and the pen's 24 left and 40 right at xl", () => {
    renderSplit("b1")
    const detail = screen.getByRole("article").parentElement as HTMLElement
    expect(tokensOf(detail)).toEqual(expect.arrayContaining(["pl-4", "pr-6", "xl:pl-6", "xl:pr-10"]))
  })
})

describe("pen state: Bookmarks · selected · Desktop (xiPHw)", () => {
  it("pen: Bookmarks · selected · Desktop (xiPHw)", () => {
    renderSplit("b1")
    const selected = screen.getByRole("button", { name: /Ferry study/ })
    expect(selected.getAttribute("aria-current")).toBe("true")
    expect(tokensOf(selected)).toEqual(expect.arrayContaining(["border-l-[3px]", "border-b", "bg-parchment-selected-wash"]))
    expect(screen.getByRole("article").parentElement?.className).toContain("border-l")
    expect(screen.getByText("Bookmarked for:")).toBeTruthy()
  })
})

describe("pen state: Bookmarks · unselected · Desktop (OB5NA)", () => {
  it("pen: Bookmarks · unselected · Desktop (OB5NA)", () => {
    renderSplit(null)
    const row = screen.getByText("Ferry study").closest("button") as HTMLElement
    expect(row.getAttribute("aria-current")).toBeNull()
    expect(tokensOf(row)).toEqual(expect.arrayContaining(["border", "border-parchment-rule", "bg-parchment-sheet"]))
    const prompt = screen.getByText("Select a bookmark to see its details and notes.")
    expect(tokensOf(prompt.parentElement as HTMLElement)).toEqual(expect.arrayContaining(["border-l", "pl-4", "xl:pl-6"]))
  })
})

describe("pen state: Bookmarks · list · Phone (BCwSg)", () => {
  it("pen: Bookmarks · list · Phone (BCwSg)", () => {
    setPhone()
    render(<BookmarksPage id={null} bookmarks={BOOKMARK_ROWS.map((row) => ({ ...row, id: String(row.id) }))} status="ready" onChanged={vi.fn()} />)
    expect(screen.getByRole("heading", { level: 1, name: "Bookmarks" }).className).toContain("text-[30px]")
    expect(screen.getByRole("navigation", { name: "Breadcrumb" }).textContent).toBe("WorkspaceBookmarks")
    expect(screen.getAllByRole("button", { name: /For:/ })).toHaveLength(BOOKMARK_ROWS.length)
    expect(screen.queryByRole("button", { name: "← Bookmarks" })).toBeNull()
  })
})

describe("pen state: Bookmarks · empty · Phone (TxIYW)", () => {
  it("pen: Bookmarks · empty · Phone (TxIYW)", () => {
    setPhone()
    render(<BookmarksPage id={null} bookmarks={[]} status="ready" onChanged={vi.fn()} />)
    expect(screen.getByRole("heading", { level: 2, name: EMPTY_HEADING })).toBeTruthy()
    expect(screen.getByText(EMPTY_GUIDANCE)).toBeTruthy()
    expect(screen.getByRole("link", { name: "Browse arguments" }).getAttribute("href")).toBe("#/arguments/all")
    expect(screen.queryByRole("region", { name: "Bookmarks" })).not.toBeNull()
  })
})

describe("pen state: Bookmarks · filtered · Phone (rTAUZ)", () => {
  it("pen: Bookmarks · filtered · Phone (rTAUZ)", () => {
    setPhone()
    render(
      <BookmarksView
        bookmarks={TWO_BOOKMARKS}
        layout="stack"
        selectedId={null}
        onSelect={vi.fn()}
        onBack={vi.fn()}
        onOpenBookmark={vi.fn()}
        onStatusChange={vi.fn()}
        onAddNote={vi.fn()}
        onDeleteNote={vi.fn()}
        onRemove={vi.fn()}
        initialFilters={{ argument: "Nothing matches", claim: "all", evidenceType: "all", savedDate: "all" }}
      />,
    )
    expect(screen.getByText("No bookmarks match these filters.")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Clear filters" })).toBeTruthy()
  })
})
