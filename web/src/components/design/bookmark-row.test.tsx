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
