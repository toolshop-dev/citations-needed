import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { AllArgumentsPage } from "@/pages/AllArgumentsPage"
import { BookmarksPage } from "@/pages/BookmarksPage"
import { SettingsPage } from "@/pages/SettingsPage"
import { json, stubApi } from "@/test/fake-api"

const SETTINGS = {
  stages: {
    structure: { model: "anthropic:claude-haiku-5-5", effort: "low" },
    plan: { model: "anthropic:claude-haiku-5-5", effort: "low" },
    select: { model: "anthropic:claude-sonnet-5-5", effort: "medium" },
  },
  models: ["anthropic:claude-haiku-5-5", "anthropic:claude-sonnet-5-5"],
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.scrollY = 0
})

// Moves the page to an offset and tells the listeners the window scrolled.
const scrollTo = (y: number) => {
  window.scrollY = y
  fireEvent.scroll(window)
}

const bar = () => document.querySelector<HTMLElement>('[data-slot="compact-masthead"]')

// One block per screen: the full masthead at the top, the compact bar with the page title once scrolled, and the full
// masthead back at the top with no bar.
function pageStates(name: string, title: string, heading: string, renderPage: () => Promise<void> | void) {
  describe(`sticky masthead on ${name}`, () => {
    it("shows the full masthead and no compact bar at the top", async () => {
      await renderPage()
      expect(screen.getByRole("heading", { level: 1, name: heading })).toBeTruthy()
      expect(bar()).toBeNull()
    })

    it("shows the compact bar with the page title once the page scrolls", async () => {
      await renderPage()
      scrollTo(240)
      expect(bar()).not.toBeNull()
      expect(bar()?.textContent).toBe(title)
      expect(bar()?.getAttribute("aria-hidden")).toBe("true")
    })

    it("removes the compact bar when the page is back at the top", async () => {
      await renderPage()
      scrollTo(240)
      expect(bar()).not.toBeNull()
      scrollTo(0)
      expect(bar()).toBeNull()
      expect(screen.getByRole("heading", { level: 1, name: heading })).toBeTruthy()
    })
  })
}

pageStates("All arguments", "All arguments", "All arguments", () => {
  stubApi({ "GET /api/arguments": () => json([]) })
  render(<AllArgumentsPage />)
  return screen.findByText("No arguments yet. Start a new one from Arguments.").then(() => undefined)
})

pageStates("Bookmarks", "Bookmarks", "Bookmarks", () => {
  render(<BookmarksPage id={null} bookmarks={[]} status="ready" onChanged={() => {}} />)
})

pageStates("Settings", "Model settings", "Model settings", async () => {
  stubApi({ "GET /api/settings": () => json(SETTINGS) })
  render(<SettingsPage />)
  await screen.findByText(/Structuring/)
})

// The bar's side padding must match where each page's h1 sits: All arguments insets its header itself, Bookmarks gets
// the main pad on phone and its own md:px-10 on desktop, and Settings has no inset of its own.
describe("compact bar side padding per page", () => {
  const classTokens = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)

  async function barFor(render: () => Promise<void> | void) {
    await render()
    scrollTo(240)
    const el = bar()
    expect(el).not.toBeNull()
    return classTokens(el!)
  }

  it("All arguments pads the bar px-5 on phone and md:px-10 on desktop", async () => {
    const tokens = await barFor(() => {
      stubApi({ "GET /api/arguments": () => json([]) })
      render(<AllArgumentsPage />)
      return screen.findByText("No arguments yet. Start a new one from Arguments.").then(() => undefined)
    })
    expect(tokens).toContain("px-5")
    expect(tokens).toContain("md:px-10")
  })

  it("Bookmarks pads the bar md:px-10 only, so phone adds nothing beyond main's 20px", async () => {
    const tokens = await barFor(() => {
      render(<BookmarksPage id={null} bookmarks={[]} status="ready" onChanged={() => {}} />)
    })
    expect(tokens).toContain("md:px-10")
    expect(tokens).not.toContain("px-5")
  })

  it("Settings pads the bar px-0, so it matches the h1 at both widths", async () => {
    const tokens = await barFor(async () => {
      stubApi({ "GET /api/settings": () => json(SETTINGS) })
      render(<SettingsPage />)
      await screen.findByText(/Structuring/)
    })
    expect(tokens).toContain("px-0")
    expect(tokens).not.toContain("md:px-10")
  })
})
