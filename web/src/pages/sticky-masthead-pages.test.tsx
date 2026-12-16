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
