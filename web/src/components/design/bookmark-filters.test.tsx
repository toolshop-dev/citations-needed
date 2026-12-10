import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { BookmarkFilters, NO_FILTERS } from "@/components/design/bookmark-filters"

afterEach(() => cleanup())

describe("BookmarkFilters labels and defaults", () => {
  it("labels the date filter Date saved and shows the pen defaults", () => {
    render(
      <BookmarkFilters
        value={NO_FILTERS}
        options={{ arguments: [], claims: [], evidenceTypes: [] }}
        onChange={vi.fn()}
        onClear={vi.fn()}
      />,
    )
    expect(screen.getByText("Date saved")).toBeTruthy()
    expect(screen.queryByText("Saved")).toBeNull()
    expect(screen.getByText("All arguments")).toBeTruthy()
    expect(screen.getByText("All claims")).toBeTruthy()
    expect(screen.getByText("All types")).toBeTruthy()
    expect(screen.getByText("Any time")).toBeTruthy()
  })
})
