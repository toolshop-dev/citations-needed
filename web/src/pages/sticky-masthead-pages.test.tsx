import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { AllArgumentsPage } from "@/pages/AllArgumentsPage"
import { ArgumentsPage } from "@/pages/ArgumentsPage"
import { BookmarksPage } from "@/pages/BookmarksPage"
import { SettingsPage } from "@/pages/SettingsPage"
import { json, stubApi } from "@/test/fake-api"

const SETTINGS = {
  stages: {
    structure: { model: "anthropic:claude-haiku-5-5", effort: "low" },
    plan: { model: "anthropic:claude-haiku-5-5", effort: "low" },
    select: { model: "anthropic:claude-haiku-5-5", effort: "medium" },
  },
  models: ["anthropic:claude-haiku-5-5", "anthropic:claude-sonnet-5-5"],
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  window.scrollY = 0
})

// Moves the page to an offset and tells the listeners the window scrolled.
const scrollTo = (y: number) => {
  window.scrollY = y
  fireEvent.scroll(window)
}

const classTokens = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)

const masthead = () => document.querySelector<HTMLElement>('[data-slot="masthead"]')!
// The masthead's inner block carries the side padding, so it is the h1's parent.
const insetBlock = (h1: HTMLElement) => h1.parentElement!

// One block per screen: the full masthead at the top, the same masthead shrunk once scrolled, and the full masthead
// back at the top. Each state has exactly one heading with the page title.
function pageStates(name: string, heading: string, breadcrumb: boolean, renderPage: () => Promise<void> | void) {
  describe(`sticky masthead on ${name}`, () => {
    it("shows the full masthead with breadcrumbs and context at the top", async () => {
      await renderPage()
      expect(masthead()).not.toBeNull()
      expect(screen.getByRole("heading", { level: 1, name: heading })).toBeTruthy()
      expect(classTokens(masthead())).not.toContain("h-14")
    })

    it("shrinks the same masthead once the page scrolls, with one heading and the breadcrumbs hidden", async () => {
      await renderPage()
      scrollTo(240)
      expect(classTokens(masthead())).toContain("h-14")
      expect(classTokens(masthead().querySelector("h1")!)).toContain("text-[24px]")
      expect(classTokens(masthead().querySelector("h1")!)).toContain("font-medium")
      if (breadcrumb) {
        const nav = masthead().querySelector('nav[aria-label="Breadcrumb"]')!
        expect(nav, "breadcrumbs kept in layout").not.toBeNull()
        const block = nav.closest<HTMLElement>('[aria-hidden="true"]')!
        expect(block, "breadcrumbs hidden from assistive tech").not.toBeNull()
        expect(classTokens(block)).toContain("invisible")
        expect(classTokens(block), "breadcrumbs fade out instantly").toContain("transition-none")
      }
      expect(screen.getAllByRole("heading", { name: heading })).toHaveLength(1)
    })

    it("restores the full masthead when the page is back at the top", async () => {
      await renderPage()
      scrollTo(240)
      scrollTo(0)
      expect(classTokens(masthead())).not.toContain("h-14")
      expect(masthead().querySelector('nav[aria-label="Breadcrumb"]') !== null).toBe(breadcrumb)
      if (breadcrumb) {
        const nav = masthead().querySelector('nav[aria-label="Breadcrumb"]')!
        expect(classTokens(nav.parentElement!), "breadcrumbs stay hidden until the expansion ends").toContain("invisible")
      }
      expect(screen.getAllByRole("heading", { name: heading })).toHaveLength(1)
    })

    it("turns off the masthead transition under reduced motion", async () => {
      await renderPage()
      scrollTo(240)
      expect(classTokens(masthead())).toContain("motion-reduce:transition-none")
      expect(classTokens(masthead().querySelector("h1")!)).toContain("motion-reduce:transition-none")
    })
  })
}

pageStates("All arguments", "All arguments", true, () => {
  stubApi({ "GET /api/arguments": () => json([]) })
  render(<AllArgumentsPage />)
  return screen.findByText("Start with a claim or a rough draft. Your arguments will appear here after you submit them.").then(() => undefined)
})

pageStates("Arguments home", "Make your case.", true, () => {
  stubApi({ "GET /api/arguments": () => json([]) })
  render(<ArgumentsPage />)
  return screen.findByText("Submit your first argument above, and it’ll appear here.").then(() => undefined)
})

pageStates("Bookmarks", "Bookmarks", true, () => {
  render(<BookmarksPage id={null} bookmarks={[]} status="ready" onChanged={() => {}} />)
})

pageStates("Settings", "Model settings", false, async () => {
  stubApi({ "GET /api/settings": () => json(SETTINGS) })
  render(<SettingsPage />)
  await screen.findByText(/Structuring/)
})

// The masthead's side padding must match where each page's content sits: All arguments insets px-5 on phone and
// md:px-10 on desktop, Bookmarks gets only md:px-10 (phone takes the main pad), and Settings insets as All arguments does.
describe("masthead side padding per page", () => {
  it("All arguments insets px-5 on phone and md:px-10 on desktop", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<AllArgumentsPage />)
    await screen.findByText("Start with a claim or a rough draft. Your arguments will appear here after you submit them.")
    const tokens = classTokens(insetBlock(screen.getByRole("heading", { level: 1, name: "All arguments" })))
    expect(tokens).toContain("px-5")
    expect(tokens).toContain("md:px-10")
  })

  it("Bookmarks insets md:px-10 only", () => {
    render(<BookmarksPage id={null} bookmarks={[]} status="ready" onChanged={() => {}} />)
    const tokens = classTokens(insetBlock(screen.getByRole("heading", { level: 1, name: "Bookmarks" })))
    expect(tokens).toContain("md:px-10")
    expect(tokens).not.toContain("px-5")
  })

  it("Settings insets px-5 on phone and md:px-10 on desktop", async () => {
    stubApi({ "GET /api/settings": () => json(SETTINGS) })
    render(<SettingsPage />)
    await screen.findByText(/Structuring/)
    const tokens = classTokens(insetBlock(screen.getByRole("heading", { level: 1, name: "Model settings" })))
    expect(tokens).toContain("px-5")
    expect(tokens).toContain("md:px-10")
  })
})

// The rule sits on the masthead's inner block, so bottom padding there keeps the context line off the rule.
describe("masthead bottom padding per page", () => {
  it("Settings pads below the context line, as the other pages do", async () => {
    stubApi({ "GET /api/settings": () => json(SETTINGS) })
    render(<SettingsPage />)
    await screen.findByText(/Structuring/)
    const tokens = classTokens(insetBlock(screen.getByRole("heading", { level: 1, name: "Model settings" })))
    expect(tokens).toContain("pb-3")
    expect(tokens).toContain("md:pb-[18px]")
  })
})
