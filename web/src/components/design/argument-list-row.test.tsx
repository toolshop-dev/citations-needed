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

// Pen (r4yo6 desktop, kut4j phone): the list row has no card, no border and no padding of its own. The list draws the
// 1px rule after each row; the row is the summary and the date.
const tokensOf = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)

describe("A1: the flush list row has no card, border or padding", () => {
  it("the row element has no bg-card, no border and no padding or radius classes", () => {
    const { container } = render(<ArgumentListRow {...base} flush />)
    const row = container.querySelector('[data-slot="argument-list-row"]')!
    const tokens = tokensOf(row)
    expect(tokens).not.toContain("bg-card")
    expect(tokens.filter((t) => /^(border|rounded)/.test(t))).toEqual([])
    expect(tokens.filter((t) => /^p[xytrblse]?-/.test(t))).toEqual([])
  })

  it("the home row keeps its card (the flush row is opt-in)", () => {
    const { container } = render(<ArgumentListRow {...base} />)
    expect(tokensOf(container.querySelector('[data-slot="argument-list-row"]')!)).toContain("bg-card")
  })
})

describe("A4: the flush row lays out summary left and date with arrow right on desktop, stacked on phone", () => {
  it("the row is a column on phone and a space-between row from sm", () => {
    const { container } = render(<ArgumentListRow {...base} flush />)
    const tokens = tokensOf(container.querySelector('[data-slot="argument-list-row"]')!)
    expect(tokens).toEqual(expect.arrayContaining(["flex", "flex-col", "gap-2", "sm:flex-row", "sm:items-center", "sm:justify-between"]))
  })

  it("the summary holds the title and counts, and the date sits outside it", () => {
    render(<ArgumentListRow {...base} flush />)
    const title = screen.getByText(base.title)
    const summary = title.parentElement!
    expect(tokensOf(summary)).toEqual(expect.arrayContaining(["flex", "flex-col", "gap-[5px]"]))
    expect(summary.textContent).toContain("9 claims")
    expect(summary.textContent).not.toContain(base.lastChanged)
  })

  it("the desktop date is followed by the arrow", () => {
    render(<ArgumentListRow {...base} flush variant="desktop" lastChanged="12 Mar 2025" />)
    const date = screen.getByText("12 Mar 2025")
    expect(tokensOf(date)).toEqual(expect.arrayContaining(["text-[12px]", "text-parchment-muted-ink", "whitespace-nowrap"]))
    expect(date.nextElementSibling?.textContent).toContain("→")
    // The pen's "12 Mar 2025    →" has spaces before the arrow; whitespace-pre keeps them, where HTML would collapse them.
    expect(tokensOf(date.nextElementSibling!)).toContain("whitespace-pre")
  })

  it("the phone row has no arrow", () => {
    const { container } = render(<ArgumentListRow {...base} flush variant="phone" lastChanged="12 Mar 2025" />)
    expect(screen.getByText("12 Mar 2025")).toBeTruthy()
    expect(container.textContent).not.toContain("→")
  })
})

describe("A2 and pen: titles are 15px weight 600; desktop wraps, phone keeps one line", () => {
  it("the flush title does not truncate on desktop", () => {
    render(<ArgumentListRow {...base} flush />)
    const title = screen.getByText(base.title)
    expect(tokensOf(title)).toEqual(expect.arrayContaining(["text-[15px]", "font-semibold", "text-parchment-ink"]))
    expect(tokensOf(title)).not.toContain("truncate")
  })

  // Pen k5udzz and XfrS4: each phone title is one line with an ellipsis. The ellipsis is CSS, so the full title is kept.
  it("the flush title is one line with an ellipsis below md, and wraps from md", () => {
    render(<ArgumentListRow {...base} flush />)
    const title = screen.getByText(base.title)
    expect(tokensOf(title)).toContain("max-md:truncate")
    expect(tokensOf(title)).not.toContain("md:truncate")
  })
})
