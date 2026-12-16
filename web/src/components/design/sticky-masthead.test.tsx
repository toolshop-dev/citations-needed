import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render } from "@testing-library/react"
import { MastheadAnchor } from "@/components/design/sticky-masthead"

afterEach(() => {
  cleanup()
  window.scrollY = 0
})

const classTokens = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)
const expectTokens = (el: Element, tokens: string[]) => {
  for (const t of tokens) expect(classTokens(el), `missing ${t}`).toContain(t)
}

// Moves the page to an offset and tells the listeners the window scrolled.
const scrollTo = (y: number) => {
  window.scrollY = y
  fireEvent.scroll(window)
}

const bar = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-slot="compact-masthead"]')

describe("MastheadAnchor scroll states", () => {
  it("shows no compact bar at the top of the page", () => {
    const { container } = render(<MastheadAnchor title="Bookmarks" />)
    expect(bar(container)).toBeNull()
  })

  it("shows the compact bar with the title once the window has scrolled", () => {
    const { container } = render(<MastheadAnchor title="Bookmarks" />)
    scrollTo(180)
    const el = bar(container)
    expect(el).not.toBeNull()
    expect(el?.textContent).toBe("Bookmarks")
  })

  it("hides the compact bar again when the page is back at the top", () => {
    const { container } = render(<MastheadAnchor title="Bookmarks" />)
    scrollTo(180)
    expect(bar(container)).not.toBeNull()
    scrollTo(0)
    expect(bar(container)).toBeNull()
  })

  it("reads the offset on mount, so a page already scrolled shows the bar", () => {
    window.scrollY = 90
    const { container } = render(<MastheadAnchor title="Bookmarks" />)
    expect(bar(container)).not.toBeNull()
  })
})

describe("MastheadAnchor compact bar classes", () => {
  it("is aria-hidden and carries the 56px, 24px Source Serif, paper and rule classes", () => {
    const { container } = render(<MastheadAnchor title="Bookmarks" />)
    scrollTo(180)
    const el = bar(container)!
    expect(el.getAttribute("aria-hidden")).toBe("true")
    // The type (font-heading, text-[24px], font-medium) sits on the title paragraph; see the next test.
    expectTokens(el, [
      "h-14",
      "bg-parchment-paper",
      "border-b",
      "border-parchment-rule",
      "px-5",
      "md:px-10",
    ])
  })

  it("sets the title in the bar's paragraph with the heading face and a single line", () => {
    const { container } = render(<MastheadAnchor title="All arguments" />)
    scrollTo(180)
    const p = bar(container)!.querySelector("p")!
    expect(p.textContent).toBe("All arguments")
    expectTokens(p, ["truncate", "font-heading", "text-[24px]", "font-medium", "leading-none", "text-parchment-ink"])
  })

  it("has an enter animation that reduced motion turns off", () => {
    const { container } = render(<MastheadAnchor title="Bookmarks" />)
    scrollTo(180)
    expectTokens(bar(container)!, ["animate-in", "fade-in", "duration-200", "motion-reduce:animate-none"])
  })
})

describe("MastheadAnchor layout", () => {
  it("is a zero-height sticky anchor at the top, so it takes no space in the column", () => {
    const { container } = render(<MastheadAnchor title="Bookmarks" />)
    const anchor = container.firstElementChild as HTMLElement
    expectTokens(anchor, ["sticky", "top-0", "h-0", "z-20"])
  })

  it("keeps the anchor in place when the bar appears", () => {
    const { container } = render(<MastheadAnchor title="Bookmarks" />)
    scrollTo(180)
    const anchor = container.firstElementChild as HTMLElement
    expectTokens(anchor, ["sticky", "top-0", "h-0"])
    expect(anchor.contains(bar(container))).toBe(true)
  })
})

describe("MastheadAnchor scroll listener", () => {
  it("adds a passive scroll listener and removes it on unmount", () => {
    const add = vi.spyOn(window, "addEventListener")
    const remove = vi.spyOn(window, "removeEventListener")
    const { unmount } = render(<MastheadAnchor title="Bookmarks" />)
    const added = add.mock.calls.find(([type]) => type === "scroll")
    expect(added).toBeDefined()
    expect(added?.[2]).toEqual(expect.objectContaining({ passive: true }))
    unmount()
    const removed = remove.mock.calls.find(([type]) => type === "scroll")
    expect(removed?.[1]).toBe(added?.[1])
    add.mockRestore()
    remove.mockRestore()
  })
})
