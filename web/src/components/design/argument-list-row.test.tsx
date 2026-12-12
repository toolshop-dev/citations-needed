import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { ArgumentListRow } from "@/components/design/argument-list-row"

afterEach(() => cleanup())

const base = {
  title: "Cities should build more housing",
  claimCount: 9,
  flaggedCount: 3,
  bookmarkCount: 2,
  lastChanged: "8 Dec 2026",
}

describe("criterion 14: the date on phone", () => {
  it("renders the date on its own line, outside the counts line", () => {
    render(<ArgumentListRow {...base} variant="phone" />)
    const date = screen.getByText("8 Dec 2026")
    const counts = screen.getByText("9 claims · 3 flagged claims · 2 bookmarks")
    expect(counts.contains(date)).toBe(false)
  })
})

describe("criterion 2: ArgumentListRow shows title, counts and date", () => {
  it("shows the title, plural counts with nouns, and the last-changed date", () => {
    render(<ArgumentListRow {...base} />)
    expect(screen.getByText("Cities should build more housing")).toBeTruthy()
    expect(screen.getByText("9 claims · 3 flagged claims · 2 bookmarks")).toBeTruthy()
    expect(screen.getByText("8 Dec 2026")).toBeTruthy()
  })

  it("uses singular nouns for one", () => {
    render(<ArgumentListRow {...base} claimCount={1} flaggedCount={1} bookmarkCount={1} />)
    expect(screen.getByText("1 claim · 1 flagged claim · 1 bookmark")).toBeTruthy()
  })

  it("sets data-variant for desktop and phone", () => {
    const { unmount } = render(<ArgumentListRow {...base} variant="desktop" />)
    expect(screen.getByText(base.title).closest("[data-variant]")?.getAttribute("data-variant")).toBe("desktop")
    unmount()
    render(<ArgumentListRow {...base} variant="phone" />)
    expect(screen.getByText(base.title).closest("[data-variant]")?.getAttribute("data-variant")).toBe("phone")
  })
})

// Pen Argument · List · Phone (XfrS4): "Last changed" is "12 Mar 2025" with no arrow.
// Desktop (s7AAOs) is "12 Mar 2025    →", so the arrow belongs to the desktop variant only.
describe("pen: the arrow after the date is desktop only", () => {
  it("phone variant renders the date with no arrow", () => {
    const { container } = render(<ArgumentListRow {...base} variant="phone" lastChanged="12 Mar 2025" />)
    expect(container.textContent).toContain("12 Mar 2025")
    expect(container.textContent).not.toContain("→")
  })

  it("desktop variant renders the arrow after the date", () => {
    const { container } = render(<ArgumentListRow {...base} variant="desktop" lastChanged="12 Mar 2025" />)
    expect(container.textContent).toContain("12 Mar 2025")
    expect(container.textContent).toContain("→")
  })
})
