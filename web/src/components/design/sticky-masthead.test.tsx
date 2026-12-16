import { afterEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { Masthead } from "@/components/design/sticky-masthead"

afterEach(() => {
  cleanup()
  window.scrollY = 0
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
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

const masthead = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-slot="masthead"]')!
const titleOf = (container: HTMLElement) => container.querySelector<HTMLElement>("h1")!

function renderMasthead() {
  return render(
    <Masthead
      title="Bookmarks"
      size="text-[30px] md:text-[38px]"
      inset="md:px-10"
      spacing="gap-[5px] pt-3 pb-3 md:pt-5 md:pb-[18px]"
      breadcrumbs={
        <nav aria-label="Breadcrumb">
          <span>Workspace</span>
        </nav>
      }
      context={<p>Revisit saved works.</p>}
    />,
  )
}

describe("Masthead at the top of the page", () => {
  it("shows the breadcrumbs, the title heading and the context line", () => {
    renderMasthead()
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeTruthy()
    expect(screen.getByRole("heading", { level: 1, name: "Bookmarks" })).toBeTruthy()
    expect(screen.getByText("Revisit saved works.")).toBeTruthy()
  })

  it("has the full title size and no compact height", () => {
    const { container } = renderMasthead()
    expectTokens(titleOf(container), ["text-[30px]", "md:text-[38px]", "font-heading"])
    expect(classTokens(masthead(container))).not.toContain("h-14")
  })
})

describe("Masthead once the page scrolls", () => {
  it("keeps the breadcrumbs and the context line in layout, hidden and out of the accessibility tree", () => {
    renderMasthead()
    scrollTo(240)
    const nav = screen.getByRole("navigation", { hidden: true, name: "Breadcrumb" })
    const navBlock = nav.closest<HTMLElement>('[aria-hidden="true"]')!
    expect(navBlock, "breadcrumbs wrapper aria-hidden").not.toBeNull()
    expect(classTokens(navBlock), "breadcrumbs wrapper class").toContain("invisible")
    const context = screen.getByText("Revisit saved works.")
    const contextBlock = context.closest<HTMLElement>('[aria-hidden="true"]')!
    expect(contextBlock, "context wrapper aria-hidden").not.toBeNull()
    expect(classTokens(contextBlock), "context wrapper class").toContain("invisible")
    expect(screen.queryByRole("navigation", { name: "Breadcrumb" })).toBeNull()
  })

  it("is the 56px sticky masthead with the 24px title and the paper fill and a full-width rule", () => {
    const { container } = renderMasthead()
    scrollTo(240)
    expectTokens(masthead(container), ["sticky", "top-0", "h-14", "bg-parchment-paper", "border-b", "border-parchment-rule"])
    expectTokens(titleOf(container), ["font-heading", "text-[24px]", "font-medium", "leading-none"])
  })

  it("keeps exactly one heading with the page title", () => {
    renderMasthead()
    scrollTo(240)
    expect(screen.getAllByRole("heading", { name: "Bookmarks" })).toHaveLength(1)
  })

  it("restores the full masthead when the page is back at the top", () => {
    const { container } = renderMasthead()
    scrollTo(240)
    scrollTo(0)
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeTruthy()
    expect(screen.getByText("Revisit saved works.")).toBeTruthy()
    expect(classTokens(masthead(container))).not.toContain("h-14")
    expect(classTokens(titleOf(container))).not.toContain("text-[24px]")
    expect(screen.getAllByRole("heading", { name: "Bookmarks" })).toHaveLength(1)
  })
})

describe("Masthead keeps the content below in place", () => {
  // jsdom has no layout, so the measured height of the full masthead is stubbed.
  function stubFullHeight(px: number) {
    return vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(px)
  }

  it("takes the full masthead height from the page while it is full", () => {
    stubFullHeight(130)
    const { container } = renderMasthead()
    expect(masthead(container).style.height).toBe("130px")
  })

  it("adds a bottom margin of the difference so the page below does not move", () => {
    stubFullHeight(130)
    const { container } = renderMasthead()
    scrollTo(240)
    expect(masthead(container).style.marginBottom).toBe("74px")
  })

  it("keeps the content below in place when the page mounts already scrolled", () => {
    stubFullHeight(130)
    window.scrollY = 300
    const { container } = renderMasthead()
    expect(masthead(container).style.marginBottom).toBe("74px")
    expect(masthead(container).style.height).toBe("56px")
  })

  it("re-measures when the content grows while the page is full, so the margin uses the new height", () => {
    const height = stubFullHeight(130)
    const { container } = renderMasthead()
    height.mockReturnValue(170)
    scrollTo(240)
    expect(masthead(container).style.marginBottom).toBe("114px")
  })

  it("re-measures on resize while compact", () => {
    const height = stubFullHeight(130)
    const { container } = renderMasthead()
    scrollTo(240)
    height.mockReturnValue(170)
    fireEvent(window, new Event("resize"))
    expect(masthead(container).style.marginBottom).toBe("114px")
  })

  it("re-measures when the inner block resizes, in both states", () => {
    const observed: Array<() => void> = []
    class FakeResizeObserver {
      constructor(callback: () => void) {
        observed.push(callback)
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal("ResizeObserver", FakeResizeObserver)
    const height = stubFullHeight(130)
    const { container } = renderMasthead()
    scrollTo(240)
    height.mockReturnValue(170)
    act(() => observed.forEach((callback) => callback()))
    expect(masthead(container).style.marginBottom).toBe("114px")
  })

  it("removes the margin when back at the top", () => {
    stubFullHeight(130)
    const { container } = renderMasthead()
    scrollTo(240)
    scrollTo(0)
    expect(masthead(container).style.marginBottom).toBe("0px")
  })
})

describe("Masthead reduced motion", () => {
  it("turns off the transition on the masthead and the title", () => {
    const { container } = renderMasthead()
    scrollTo(240)
    const transitioning = [masthead(container), titleOf(container)]
    for (const el of transitioning) {
      expect(classTokens(el), "transition class").toContain("motion-reduce:transition-none")
    }
  })

  it("has no transition class without the motion-reduce variant", () => {
    const { container } = renderMasthead()
    scrollTo(240)
    const all = [masthead(container), ...Array.from(masthead(container).querySelectorAll("*")), titleOf(container)]
    for (const el of all) {
      const bare = classTokens(el).filter((t) => /^transition/.test(t) && t !== "motion-reduce:transition-none")
      if (bare.length > 0) {
        expect(classTokens(el), `transition without motion-reduce on ${el.tagName}`).toContain("motion-reduce:transition-none")
      }
    }
  })

  it("transitions the height and the title size", () => {
    const { container } = renderMasthead()
    expectTokens(masthead(container), ["transition-[height,margin-bottom]", "duration-200"])
    expectTokens(titleOf(container), ["transition-[font-size]", "duration-200"])
  })
})

describe("Masthead scroll listener", () => {
  it("adds a passive scroll listener and removes it on unmount", () => {
    const add = vi.spyOn(window, "addEventListener")
    const remove = vi.spyOn(window, "removeEventListener")
    const { unmount } = renderMasthead()
    const added = add.mock.calls.find(([type]) => type === "scroll")
    expect(added).toBeDefined()
    expect(added?.[2]).toEqual(expect.objectContaining({ passive: true }))
    unmount()
    const removed = remove.mock.calls.find(([type]) => type === "scroll")
    expect(removed?.[1]).toBe(added?.[1])
  })

  it("centres the compact title in the 56px bar", () => {
    // The title sits 20px into the inner block. Its 24px compact line box centred on 28px puts the block 4px up.
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockReturnValue(20)
    const { container } = renderMasthead()
    scrollTo(240)
    const inner = titleOf(container).parentElement!
    expect(inner.style.top).toBe("-4px")
  })

  it("reads the offset on mount, so a page already scrolled starts compact", () => {
    window.scrollY = 90
    const { container } = renderMasthead()
    expect(classTokens(masthead(container))).toContain("h-14")
  })
})
