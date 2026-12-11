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
    const counts = screen.getByText("9 claims")
    expect(counts.parentElement?.contains(date)).toBe(false)
  })
})

describe("criterion 2: ArgumentListRow shows title, counts and date", () => {
  it("shows the title, plural counts with nouns, and the last-changed date", () => {
    render(<ArgumentListRow {...base} />)
    expect(screen.getByText("Cities should build more housing")).toBeTruthy()
    expect(screen.getByText("9 claims")).toBeTruthy()
    expect(screen.getByText("3 flagged")).toBeTruthy()
    expect(screen.getByText("2 bookmarks")).toBeTruthy()
    expect(screen.getByText("8 Dec 2026")).toBeTruthy()
  })

  it("uses singular nouns for one", () => {
    render(<ArgumentListRow {...base} claimCount={1} flaggedCount={1} bookmarkCount={1} />)
    expect(screen.getByText("1 claim")).toBeTruthy()
    expect(screen.getByText("1 flagged")).toBeTruthy()
    expect(screen.getByText("1 bookmark")).toBeTruthy()
  })

  it("sets data-variant for desktop and phone", () => {
    const { unmount } = render(<ArgumentListRow {...base} variant="desktop" />)
    expect(screen.getByText(base.title).closest("[data-variant]")?.getAttribute("data-variant")).toBe("desktop")
    unmount()
    render(<ArgumentListRow {...base} variant="phone" />)
    expect(screen.getByText(base.title).closest("[data-variant]")?.getAttribute("data-variant")).toBe("phone")
  })
})
