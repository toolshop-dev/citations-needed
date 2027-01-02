import { afterEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { Masthead } from "@/components/design/sticky-masthead"

// jsdom has no layout, so heights come from stubs that follow the element's state, as a browser would lay it out.
// The title is its full line box while full and its 24px compact line box when compact, unless it has an explicit
// height style, which wins. The inner block is the chrome (padding, breadcrumbs, context) plus the title.
const TITLE_FULL = 41
const TITLE_COMPACT = 24
const CHROME = 60
// compactTitle is the title's natural line box while compact (it can change, for example when a web font loads).
const sizes = { title: TITLE_FULL, compactTitle: TITLE_COMPACT, chrome: CHROME }

afterEach(() => {
  cleanup()
  window.scrollY = 0
  sizes.title = TITLE_FULL
  sizes.compactTitle = TITLE_COMPACT
  sizes.chrome = CHROME
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

// The title's box is its natural height, or its min-height pin when that is larger, as a browser lays it out. An
// explicit height is a fixed box and wins over the natural height.
function titleHeight(h1: HTMLElement) {
  if (h1.style.height) return parseFloat(h1.style.height)
  const natural = h1.classList.contains("text-[24px]") ? sizes.compactTitle : sizes.title
  return Math.max(natural, parseFloat(h1.style.minHeight) || 0)
}

function stubMatchMedia(reducedMotion: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: reducedMotion && query === "(prefers-reduced-motion: reduce)",
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })),
  )
}

function stubLayout() {
  return vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
    if (this.tagName === "H1") return titleHeight(this)
    if (this.parentElement?.getAttribute("data-slot") === "masthead") {
      return sizes.chrome + titleHeight(this.querySelector("h1")!)
    }
    return 0
  })
}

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

describe("Masthead switches state at the full masthead height", () => {
  it("stays full while the page has scrolled less than the full masthead height", () => {
    stubLayout()
    const { container } = renderMasthead()
    scrollTo(100)
    expect(classTokens(masthead(container))).not.toContain("h-14")
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeTruthy()
  })

  it("compacts once the page has scrolled the full masthead height", () => {
    stubLayout()
    const { container } = renderMasthead()
    scrollTo(100)
    scrollTo(101)
    expect(classTokens(masthead(container))).toContain("h-14")
  })

  // A long title (the argument's first line can be 120 characters) stays on one line with an ellipsis while compact, so the
  // 56 px window never shows a cut-through of wrapped lines. At full size it wraps, and a long unbroken word breaks.
  it("cuts the compact title to one line with an ellipsis, and lets the full title wrap", () => {
    stubLayout()
    const { container } = renderMasthead()
    const text = () => titleOf(container).querySelector("span")!
    expect(classTokens(text())).toEqual(expect.arrayContaining(["break-words", "min-w-0"]))
    expect(classTokens(text())).not.toContain("truncate")
    scrollTo(100)
    scrollTo(101)
    expect(classTokens(text())).toEqual(expect.arrayContaining(["truncate", "min-w-0"]))
    expect(classTokens(text())).not.toContain("break-words")
  })

  it("expands once scrollY drops back below the threshold", () => {
    stubLayout()
    const { container } = renderMasthead()
    scrollTo(240)
    scrollTo(100)
    expect(classTokens(masthead(container))).not.toContain("h-14")
  })
})

describe("Masthead text group transitions", () => {
  // The breadcrumbs are aria-hidden while compact, so they are found with hidden: true.
  const navWrapper = () => screen.getByRole("navigation", { hidden: true, name: "Breadcrumb" }).parentElement!
  const contextWrapper = () => screen.getByText("Revisit saved works.").parentElement!

  it("fades the breadcrumbs and context out instantly when compact", () => {
    stubLayout()
    renderMasthead()
    scrollTo(240)
    for (const wrapper of [navWrapper(), contextWrapper()]) {
      expectTokens(wrapper, ["transition-none", "opacity-0", "invisible"])
    }
  })

  it("fades the breadcrumbs and context in once the masthead has expanded, when back at the top", () => {
    vi.useFakeTimers()
    stubLayout()
    renderMasthead()
    scrollTo(240)
    scrollTo(0)
    for (const wrapper of [navWrapper(), contextWrapper()]) {
      expectTokens(wrapper, ["invisible", "opacity-0", "transition-none"])
    }
    act(() => {
      vi.advanceTimersByTime(200)
    })
    for (const wrapper of [navWrapper(), contextWrapper()]) {
      expectTokens(wrapper, ["transition-opacity", "duration-200", "opacity-100"])
      expect(classTokens(wrapper)).not.toContain("invisible")
    }
  })

  it("keeps the breadcrumbs and context invisible and out of the accessibility tree until the expansion ends", () => {
    vi.useFakeTimers()
    stubLayout()
    renderMasthead()
    scrollTo(240)
    scrollTo(0)
    expect(screen.queryByRole("navigation", { name: "Breadcrumb" })).toBeNull()
    expectTokens(contextWrapper(), ["invisible"])
    expect(contextWrapper().closest('[aria-hidden="true"]')).not.toBeNull()
    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeTruthy()
    expect(screen.getByText("Revisit saved works.").closest('[aria-hidden="true"]')).toBeNull()
  })

  it("has no text group transition or delay under reduced motion, in either state", () => {
    stubLayout()
    renderMasthead()
    const reduced = ["motion-reduce:transition-none", "motion-reduce:delay-0"]
    scrollTo(240)
    for (const wrapper of [navWrapper(), contextWrapper()]) expectTokens(wrapper, reduced)
    scrollTo(0)
    for (const wrapper of [navWrapper(), contextWrapper()]) expectTokens(wrapper, reduced)
  })

  it("keeps the compact title box while the masthead expands, then lets the title take its full size", () => {
    vi.useFakeTimers()
    stubLayout()
    const { container } = renderMasthead()
    scrollTo(240)
    scrollTo(0)
    expectTokens(titleOf(container), ["flex", "items-center"])
    expect(titleOf(container).style.minHeight).toBe("41px")
    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(titleOf(container).style.minHeight).toBe("")
  })

  it("releases the compact title height at once under reduced motion, with no hold timer", () => {
    vi.useFakeTimers()
    stubMatchMedia(true)
    stubLayout()
    const { container } = renderMasthead()
    scrollTo(240)
    scrollTo(0)
    expect(titleOf(container).style.minHeight).toBe("")
    expect(vi.getTimerCount()).toBe(0)
  })

  it("still holds the compact title height for the expansion when reduced motion is off", () => {
    vi.useFakeTimers()
    stubMatchMedia(false)
    stubLayout()
    const { container } = renderMasthead()
    scrollTo(240)
    scrollTo(0)
    expect(titleOf(container).style.minHeight).toBe("41px")
    expect(vi.getTimerCount()).toBe(1)
  })
})

describe("Masthead full-size title with a line limit", () => {
  it("gives the full-size clamp the same descender room as the one-line title", () => {
    render(<Masthead title="A long title" size="text-[28px]" inset="" titleLines={4} onTitleClampChange={vi.fn()} />)
    const span = screen.getByText("A long title") as HTMLElement
    expect(span.style.paddingTop).toBe("0.1em")
    expect(span.style.paddingBottom).toBe("0.1em")
    expect(span.style.marginTop).toBe("-0.1em")
    expect(span.style.marginBottom).toBe("-0.1em")
    expect((span.style as unknown as Record<string, string>).WebkitLineClamp).toBe("4")
    expect(span.style.overflow).toBe("hidden")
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
    expectTokens(titleOf(container), ["font-heading", "text-[24px]", "font-medium", "leading-[1.12]"])
  })

  // The one-line title is cut with truncate (overflow hidden), which clips the descenders of g, p and y at 1.12. It gets the
  // same padding as the full clamp, with a matching negative margin, so its box and the page do not move.
  it("gives the one-line title room for its descenders, and keeps it one line with an ellipsis", () => {
    const { container } = renderMasthead()
    scrollTo(240)
    const span = titleOf(container).firstElementChild as HTMLElement
    expectTokens(span, ["truncate", "min-w-0"])
    expect(span.style.paddingTop).toBe("0.1em")
    expect(span.style.paddingBottom).toBe("0.1em")
    expect(span.style.marginTop).toBe("-0.1em")
    expect(span.style.marginBottom).toBe("-0.1em")
    expect((span.style as unknown as Record<string, string>).WebkitLineClamp, "no line clamp while compact").toBe("")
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
    // Still hidden from assistive tech for the expansion hold, so found with hidden: true.
    expect(screen.getByRole("navigation", { hidden: true, name: "Breadcrumb" })).toBeTruthy()
    expect(screen.getByText("Revisit saved works.")).toBeTruthy()
    expect(classTokens(masthead(container))).not.toContain("h-14")
    expect(classTokens(titleOf(container))).not.toContain("text-[24px]")
    expect(screen.getAllByRole("heading", { name: "Bookmarks" })).toHaveLength(1)
  })
})

describe("Masthead keeps the content below in place", () => {
  // Full block: 60 chrome + 41 title = 101. Compact margin: 101 - 56 = 45.

  it("takes the full masthead height from the page while it is full", () => {
    stubLayout()
    const { container } = renderMasthead()
    expect(masthead(container).style.height).toBe("101px")
  })

  it("adds a bottom margin of the difference so the page below does not move", () => {
    stubLayout()
    const { container } = renderMasthead()
    scrollTo(240)
    expect(masthead(container).style.marginBottom).toBe("45px")
  })

  it("keeps the content below in place when the page mounts already scrolled", () => {
    stubLayout()
    window.scrollY = 300
    const { container } = renderMasthead()
    expect(masthead(container).style.height).toBe("56px")
    expect(masthead(container).style.marginBottom).toBe("45px")
  })

  it("gives the compact title the full title height, so the block keeps its height", () => {
    stubLayout()
    const { container } = renderMasthead()
    scrollTo(240)
    expect(titleOf(container).style.minHeight).toBe("41px")
    expect(titleOf(container).style.height).toBe("")
  })

  it("follows a compact title that grows, so the margin and the 56px bar stay right", () => {
    stubLayout()
    const { container } = renderMasthead()
    scrollTo(240)
    sizes.compactTitle = 50
    scrollTo(241)
    expect(masthead(container).style.height).toBe("56px")
    expect(masthead(container).style.marginBottom).toBe("54px")
  })

  it("starts the inner block's top at a numeric 0 in the full state, so the offset transitions from px", () => {
    stubLayout()
    const { container } = renderMasthead()
    expect(titleOf(container).parentElement!.style.top).toBe("0px")
    scrollTo(240)
    expect(titleOf(container).parentElement!.style.top).toMatch(/^-?[\d.]+px$/)
  })

  it("re-measures when the content grows while the page is full, so the margin uses the new height", () => {
    stubLayout()
    const { container } = renderMasthead()
    sizes.title = 50
    scrollTo(240)
    expect(masthead(container).style.marginBottom).toBe("54px")
  })

  it("re-measures on resize while compact", () => {
    stubLayout()
    const { container } = renderMasthead()
    scrollTo(240)
    sizes.chrome = 80
    fireEvent(window, new Event("resize"))
    expect(masthead(container).style.marginBottom).toBe("65px")
  })

  it("re-measures when the inner block resizes while compact", () => {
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
    stubLayout()
    const { container } = renderMasthead()
    scrollTo(240)
    sizes.chrome = 80
    act(() => observed.forEach((callback) => callback()))
    expect(masthead(container).style.marginBottom).toBe("65px")
  })

  it("removes the margin when back at the top", () => {
    stubLayout()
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
    // The title sits 20px into the inner block and is 41px tall. Its centre (40.5px) lands on 28px, so the block moves up 12.5px.
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockReturnValue(20)
    stubLayout()
    const { container } = renderMasthead()
    scrollTo(240)
    const inner = titleOf(container).parentElement!
    expect(inner.style.top).toBe("-12.5px")
  })

  it("reads the offset on mount, so a page already scrolled starts compact", () => {
    stubLayout()
    window.scrollY = 150
    const { container } = renderMasthead()
    expect(classTokens(masthead(container))).toContain("h-14")
  })
})
