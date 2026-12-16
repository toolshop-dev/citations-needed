import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { BookmarkRow } from "@/components/design/bookmark-row"

afterEach(() => cleanup())

describe("BookmarkRow For line", () => {
  it("sets the For line in 11 px claim-preview ink", () => {
    render(
      <BookmarkRow
        bookmark={{ id: "b1", title: "Ferry study", authors: "A. One", year: 2021, claimText: "Ferries emit less" }}
        selected={false}
        onSelect={vi.fn()}
      />,
    )
    const line = screen.getByText("For: Ferries emit less")
    expect(line.className).toContain("text-[11px]")
    expect(line.className).toContain("text-parchment-claim-preview")
  })
})

describe("BookmarkRow selected state", () => {
  it("a selected row uses the selected wash and an ink title", () => {
    render(
      <BookmarkRow
        bookmark={{ id: "b1", title: "Ferry study", authors: "A. One", year: 2021, claimText: "Ferries emit less" }}
        selected
        onSelect={vi.fn()}
      />,
    )
    const row = screen.getByText("Ferry study").closest("button") as HTMLElement
    expect(row.className).toContain("bg-parchment-selected-wash")
    expect(screen.getByText("Ferry study").className).toContain("text-parchment-ink")
  })
})

describe("BookmarkRow pen geometry", () => {
  const bookmark = { id: "b1", title: "Ferry study", authors: "A. One", year: 2021, claimText: "Ferries emit less" }
  const tokens = (el: HTMLElement) => el.className.split(/\s+/)

  it("uses the pen's 12 px padding, 6 px gap and 4 px radius", () => {
    render(<BookmarkRow bookmark={bookmark} selected={false} onSelect={vi.fn()} />)
    const row = screen.getByText("Ferry study").closest("button") as HTMLElement
    expect(tokens(row)).toEqual(expect.arrayContaining(["p-3", "gap-1.5", "rounded-[4px]"]))
  })

  it("a selected row has a 3 px accent left border and a 1 px accent bottom border, and no full border", () => {
    render(<BookmarkRow bookmark={bookmark} selected onSelect={vi.fn()} />)
    const row = screen.getByText("Ferry study").closest("button") as HTMLElement
    expect(tokens(row)).toEqual(expect.arrayContaining(["border-l-[3px]", "border-b", "border-parchment-accent"]))
    expect(tokens(row)).not.toContain("border")
    expect(tokens(row)).not.toContain("border-parchment-rule")
  })

  it("the title is ink in selected and unselected rows, and the row line height is 1.44", () => {
    const { unmount } = render(<BookmarkRow bookmark={bookmark} selected={false} onSelect={vi.fn()} />)
    expect(screen.getByText("Ferry study").className).toContain("text-parchment-ink")
    expect(tokens(screen.getByText("Ferry study").closest("button") as HTMLElement)).toContain("leading-[1.44]")
    unmount()
    render(<BookmarkRow bookmark={bookmark} selected onSelect={vi.fn()} />)
    expect(screen.getByText("Ferry study").className).toContain("text-parchment-ink")
  })
})
