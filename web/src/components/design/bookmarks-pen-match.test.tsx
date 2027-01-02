import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { BookmarkDetail, WorkTitle } from "@/components/design/bookmark-detail"
import { BookmarkFilters, NO_FILTERS } from "@/components/design/bookmark-filters"
import { BookmarkNotes } from "@/components/design/bookmark-notes"
import { BookmarksView } from "@/components/design/bookmarks-view"
import { Masthead } from "@/components/design/sticky-masthead"
import { ReadingStatusControl } from "@/components/design/reading-status"
import { BOOKMARK_FIXTURE } from "@/test/bookmark-fixture"

afterEach(() => cleanup())

const classesOf = (el: Element | null | undefined) => (el?.className ?? "").split(/\s+/)

// Pen (Bookmarks · Empty · Desktop, w6Lip): with no bookmarks, the page is one centred state and has no columns.
describe("pen: Bookmarks · Empty · Desktop (no columns)", () => {
  it("renders the empty state without the list and detail grid, centred in the page", () => {
    const { container } = render(
      <BookmarksView
        bookmarks={[]}
        layout="split"
        selectedId={null}
        onSelect={vi.fn()}
        onOpenBookmark={vi.fn()}
        onStatusChange={vi.fn()}
        onAddNote={vi.fn()}
        onDeleteNote={vi.fn()}
        onRemove={vi.fn()}
      />,
    )
    expect(container.querySelector(".grid")).toBeNull()
    expect(screen.getByRole("heading", { level: 2, name: "No bookmarks yet" })).toBeTruthy()
    expect(classesOf(screen.getByRole("region", { name: "Bookmarks" })).join(" ")).toContain("items-center")
  })
})

// Pen (Bookmarks · Empty · Phone, TxIYW): the icon sits 42 px below the masthead. The page wrapper adds 16 px on phone,
// so the empty state's own top padding is 26 px.
describe("pen: Bookmarks · Empty · Phone (42 px below the masthead)", () => {
  it("uses 26 px of top padding on the stack layout, so with the 16 px wrapper the icon is 42 px down", () => {
    render(
      <BookmarksView
        bookmarks={[]}
        layout="stack"
        selectedId={null}
        onSelect={vi.fn()}
        onOpenBookmark={vi.fn()}
        onStatusChange={vi.fn()}
        onAddNote={vi.fn()}
        onDeleteNote={vi.fn()}
        onRemove={vi.fn()}
      />,
    )
    expect(classesOf(screen.getByRole("region", { name: "Bookmarks" }))).toEqual(expect.arrayContaining(["pt-[26px]"]))
  })
})

// Pen: the filter fields are two columns on phone and from xl, as in the 356 px list. Between them, the 260 px list
// takes one column, so "All arguments" is not cut off at 800 px.
describe("filters at the 800 px width", () => {
  it("the fields are one column from md to xl, two on phone and from xl", () => {
    render(<BookmarkFilters value={NO_FILTERS} options={{ arguments: [], claims: [], evidenceTypes: [] }} onChange={vi.fn()} onClear={vi.fn()} />)
    const grid = screen.getByRole("combobox", { name: "Argument" }).closest(".grid") as HTMLElement
    expect(classesOf(grid)).toEqual(expect.arrayContaining(["grid-cols-2", "md:grid-cols-1", "xl:grid-cols-2"]))
  })

  it("the filter heading is 11 px with 1 px letter spacing", () => {
    render(<BookmarkFilters value={NO_FILTERS} options={{ arguments: [], claims: [], evidenceTypes: [] }} onChange={vi.fn()} onClear={vi.fn()} />)
    const heading = screen.getByText("FILTER SAVED READING")
    expect(classesOf(heading)).toEqual(expect.arrayContaining(["text-[11px]", "tracking-[1px]"]))
  })

  it("the evidence filter shows the label for a saved evidence value, not the value itself", () => {
    render(
      <BookmarkFilters
        value={{ ...NO_FILTERS, evidenceType: "logic_gap" }}
        options={{ arguments: [], claims: [], evidenceTypes: ["logic_gap"] }}
        onChange={vi.fn()}
        onClear={vi.fn()}
      />,
    )
    const trigger = screen.getByRole("combobox", { name: "Evidence type" })
    expect(trigger.textContent).toContain("Logic gap")
    expect(trigger.textContent).not.toContain("logic_gap")
  })
})

// Pen: a note is its text, then the date with "Delete note"; the input is full width and 36 px high, with "Add note" below.
describe("pen: notes", () => {
  const notes = [{ id: "n1", text: "Check the pilot sites.", savedAt: "2026-11-03T09:12:00Z" }]

  it("shows the text first, then the date and Delete note on one row", () => {
    render(<BookmarkNotes notes={notes} onAddNote={vi.fn()} onDeleteNote={vi.fn()} />)
    const item = screen.getByText("Check the pilot sites.").closest("li") as HTMLElement
    const [text, row] = Array.from(item.children)
    expect(text.textContent).toBe("Check the pilot sites.")
    expect(row.querySelector("time")?.textContent).toBe("3 Nov 2026")
    expect(row.textContent).toContain("Delete note")
  })

  it("draws the input full width at 36 px, with Add note after it", () => {
    render(<BookmarkNotes notes={notes} onAddNote={vi.fn()} onDeleteNote={vi.fn()} />)
    const input = screen.getByRole("textbox", { name: "Note" })
    expect(classesOf(input)).toEqual(expect.arrayContaining(["h-9", "w-full"]))
    const add = screen.getByRole("button", { name: "Add note" })
    expect(input.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(classesOf(add)).toContain("self-start")
  })
})

// Pen (Status choices): four buttons, 5 px apart, each as wide as its text.
describe("pen: status buttons", () => {
  it("sets the group gap to 5 px and does not stretch the buttons", () => {
    render(<ReadingStatusControl value="To read" onValueChange={vi.fn()} />)
    const group = screen.getByRole("group", { name: "Reading status" })
    expect(classesOf(group)).toContain("gap-[5px]")
    for (const button of screen.getAllByRole("button")) {
      expect(classesOf(button)).not.toContain("flex-1")
    }
  })
})

// Pen: section labels are 11 px with 1.25 px letter spacing.
describe("pen: section label letter spacing", () => {
  it("the SAVED READING label is 1.25 px tracked", () => {
    render(
      <BookmarksView
        bookmarks={[BOOKMARK_FIXTURE]}
        layout="split"
        selectedId={BOOKMARK_FIXTURE.id}
        onSelect={vi.fn()}
        onOpenBookmark={vi.fn()}
        onStatusChange={vi.fn()}
        onAddNote={vi.fn()}
        onDeleteNote={vi.fn()}
        onRemove={vi.fn()}
      />,
    )
    expect(classesOf(screen.getByText("SAVED READING"))).toEqual(expect.arrayContaining(["text-[11px]", "tracking-[1.25px]"]))
  })
})

// The export action has no pen state; it stays in the list whatever else changes.
describe("export all bookmarks", () => {
  it("stays above the filters when the view has an export handler", () => {
    render(
      <BookmarksView
        bookmarks={[BOOKMARK_FIXTURE]}
        layout="split"
        selectedId={null}
        onSelect={vi.fn()}
        onOpenBookmark={vi.fn()}
        onStatusChange={vi.fn()}
        onAddNote={vi.fn()}
        onDeleteNote={vi.fn()}
        onRemove={vi.fn()}
        onExport={vi.fn()}
      />,
    )
    expect(screen.getByRole("button", { name: "Export all bookmarks" })).toBeTruthy()
  })
})

// Phone: the masthead shows the authors cut short, so the full list must still be in the scrolling detail when it was cut.
describe("phone detail: the full author list when the masthead cut it short", () => {
  const detailProps = {
    layout: "stack" as const,
    onStatusChange: vi.fn(),
    onAddNote: vi.fn(),
    onDeleteNote: vi.fn(),
    onRemove: vi.fn(),
    onOpenBookmark: vi.fn(),
  }

  it("shows the full list when the authors were cut", () => {
    const many = "A. One, B. Two, C. Three, D. Four, E. Five, F. Six, G. Seven"
    render(<BookmarkDetail bookmark={{ ...BOOKMARK_FIXTURE, authors: many }} {...detailProps} />)
    expect(screen.getByText(`All authors: ${many}`)).toBeTruthy()
  })

  it("shows no extra line when the list was not cut", () => {
    render(<BookmarkDetail bookmark={BOOKMARK_FIXTURE} {...detailProps} />)
    expect(screen.queryByText(/All authors:/)).toBeNull()
  })
})

// Pen (Bookmarks · Filtered, rTAUZ; Bookmarks · Desktop, xiPHw and OB5NA; Bookmarks · List, BCwSg): a 1 px rule sits under
// the filters, before the rows or the no-match text, with the list's 14 px gap on each side.
describe("pen: the divider under the filters", () => {
  const props = {
    selectedId: null,
    onSelect: vi.fn(),
    onOpenBookmark: vi.fn(),
    onStatusChange: vi.fn(),
    onAddNote: vi.fn(),
    onDeleteNote: vi.fn(),
    onRemove: vi.fn(),
  }

  it.each(["split", "stack"] as const)("draws the rule after the filters and before the rows (%s)", (layout) => {
    const { container } = render(<BookmarksView {...props} bookmarks={[BOOKMARK_FIXTURE]} layout={layout} />)
    const rule = container.querySelector("div.h-px.bg-parchment-rule") as HTMLElement
    expect(rule).toBeTruthy()
    expect(rule.getAttribute("aria-hidden")).toBe("true")
    const filters = screen.getByRole("combobox", { name: "Argument" })
    expect(filters.compareDocumentPosition(rule) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const firstRow = screen.getByRole("list")
    expect(rule.compareDocumentPosition(firstRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("draws the rule before the no-match text when the filters hide every row", () => {
    const { container } = render(<BookmarksView {...props} bookmarks={[BOOKMARK_FIXTURE]} layout="stack" initialFilters={{ ...NO_FILTERS, argument: "No such argument" }} />)
    const rule = container.querySelector("div.h-px.bg-parchment-rule") as HTMLElement
    const none = screen.getByText("No bookmarks match these filters.")
    expect(rule.compareDocumentPosition(none) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

// Phone: a very long title is cut to four lines in the masthead, and the masthead reports the cut so the detail can show the
// full title. It must report on mount, so a masthead that is not cut cannot keep an earlier cut.
describe("phone masthead: a very long title", () => {
  it("reports that the title is not cut when it mounts (jsdom has no layout, so nothing is cut)", () => {
    const onClamp = vi.fn()
    render(<Masthead title="Short" size="text-[28px]" inset="" titleLines={4} onTitleClampChange={onClamp} />)
    expect(onClamp).toHaveBeenCalledWith(false)
  })

  it("cuts the full-size title to the given number of lines", () => {
    render(<Masthead title="A long title" size="text-[28px]" inset="" titleLines={4} onTitleClampChange={vi.fn()} />)
    const span = screen.getByText("A long title")
    // React sets this as a style property; jsdom keeps it on the style object, not in the style attribute.
    expect((span.style as unknown as Record<string, string>).WebkitLineClamp).toBe("4")
  })
})

describe("phone detail: the full title when the masthead cut it", () => {
  const detailProps = {
    layout: "stack" as const,
    onStatusChange: vi.fn(),
    onAddNote: vi.fn(),
    onDeleteNote: vi.fn(),
    onRemove: vi.fn(),
    onOpenBookmark: vi.fn(),
  }

  it("shows the full title when the masthead cut it", () => {
    const long = "A very long work title that the masthead cuts to four lines, so the detail keeps the whole of it"
    render(<BookmarkDetail bookmark={{ ...BOOKMARK_FIXTURE, title: long }} fullTitleShown {...detailProps} />)
    expect(screen.getByText(`Full title: ${long}`)).toBeTruthy()
  })

  it("shows no full-title line when the masthead did not cut it", () => {
    render(<BookmarkDetail bookmark={BOOKMARK_FIXTURE} {...detailProps} />)
    expect(screen.queryByText(/Full title:/)).toBeNull()
  })
})

// The phone masthead's title stays a link to the work, also when it is cut to four lines.
describe("phone masthead: the title stays a link to the work", () => {
  it("renders the title as a link with the work's URL inside the clamped masthead", () => {
    render(<Masthead title={<WorkTitle bookmark={BOOKMARK_FIXTURE} />} size="text-[28px]" inset="" titleLines={4} onTitleClampChange={vi.fn()} />)
    const link = screen.getByRole("link", { name: BOOKMARK_FIXTURE.title })
    expect(link.getAttribute("href")).toBe(BOOKMARK_FIXTURE.url)
    expect(link.closest("h1")).toBeTruthy()
  })
})
