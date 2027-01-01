import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { BOOKMARK_ROWS } from "@/test/api-fixtures"
import { json, stubApi } from "@/test/fake-api"

// Pen phone content areas. Each page sets its own top padding and gap on its content; the shell sets only the
// shared sides (20) and bottom (36).
//   Arguments · List · Phone XfrS4 (CI2JK, cTDzJ): top 28, gap 22.  New Argument · draft · Phone CpZEn (tmQRQ, xg2QH): top 28, gap 22.
//   Settings · Phone cmY77 (SS3Nh, JCrNO): top 24, gap 20.           Bookmarks · list · Phone BCwSg (qJbWD, Kca6C): top 24, gap 20.
//   Argument · Reading results · Phone PMhbh (agapl, A3G8D): top 20, gap 16.  Argument · found · Phone AgZew (d875G4, QPYxv): top 20, gap 16.
// Desktop keeps the top of 24 that the shell gave before, on every page.
// Issue 117: on the argument page the top 20 belongs to the source column, which stacks above the claims on phone.

const SETTINGS = {
  stages: {
    structure: { model: "anthropic:claude-haiku-5-5", effort: "low" },
    plan: { model: "anthropic:claude-haiku-5-5", effort: "low" },
    select: { model: "anthropic:claude-haiku-5-5", effort: "medium" },
  },
  models: ["anthropic:claude-haiku-5-5", "anthropic:claude-sonnet-5-5"],
}

const ARGUMENT = {
  id: 7,
  title: "Coffee improves focus",
  text: "Coffee improves focus.",
  claims: [{ id: "1", text: "Coffee improves focus.", evidence: "source", note: "", recency: "either" }],
}

const classTokens = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)

function setViewport(width: number) {
  window.matchMedia = ((query: string) => {
    const max = /max-width:\s*(\d+)px/.exec(query)
    const min = /min-width:\s*(\d+)px/.exec(query)
    const matches = max ? width <= Number(max[1]) : min ? width >= Number(min[1]) : false
    return {
      matches,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }
  }) as unknown as typeof window.matchMedia
}

function renderPage(hash: string, width = 390) {
  setViewport(width)
  window.location.hash = hash
  stubApi({
    "GET /api/bookmarks": () => json(BOOKMARK_ROWS),
    "GET /api/session": () => json({ status: "ok" }),
    "GET /api/arguments": () => json([]),
    "GET /api/arguments/:id": () => json(ARGUMENT),
    "GET /api/settings": () => json(SETTINGS),
  })
  render(
    <TooltipProvider>
      <App />
    </TooltipProvider>,
  )
}

// The page's content root: the first element inside the shell's main.
const pageRoot = () => (document.querySelector("main") as HTMLElement).firstElementChild as HTMLElement
// The home's masthead is its own full-width section above the home column, so the home column is found by its composer.
const homeColumn = () => document.querySelector('[data-slot="argument-composer"]')!.closest("section") as HTMLElement

beforeEach(() => {
  window.location.hash = ""
})

afterEach(() => {
  cleanup()
  delete (window as { matchMedia?: unknown }).matchMedia
  window.location.hash = ""
})

describe("pen: each page sets its own phone top padding and gap", () => {
  it("Arguments · List · Phone: top 28, gap 22", async () => {
    renderPage("#/arguments")
    await screen.findByRole("heading", { name: "Make your case." })
    const root = homeColumn()
    expect(classTokens(root)).toEqual(expect.arrayContaining(["max-md:pt-[28px]", "max-md:gap-[22px]"]))
  })

  it("Arguments home · draft · Phone: top 28, gap 22", async () => {
    renderPage("#/arguments/new")
    await waitFor(() => expect(document.querySelector("main")?.firstElementChild).toBeTruthy())
    const root = homeColumn()
    expect(classTokens(root)).toEqual(expect.arrayContaining(["max-md:pt-[28px]", "max-md:gap-[22px]"]))
  })

  it("Settings · Phone: the masthead starts at the top with its own 12 px, and the rows are 20 px apart", async () => {
    renderPage("#/settings")
    const title = await screen.findByRole("heading", { name: "Model settings" })
    expect(classTokens(pageRoot())).not.toContain("pt-6")
    expect(classTokens(title.parentElement as HTMLElement)).toContain("pt-3")
    const body = title.closest('[data-slot="masthead"]')!.nextElementSibling as HTMLElement
    expect(classTokens(body)).toEqual(expect.arrayContaining(["pt-5", "gap-5"]))
  })

  it("Bookmarks · list · Phone: masthead top 12, content top 16 and bottom 28 (BCwSg)", async () => {
    renderPage("#/bookmarks")
    const inset = (await screen.findByRole("heading", { name: "Bookmarks" })).parentElement as HTMLElement
    expect(classTokens(inset)).toContain("pt-3")
    const body = inset.closest('[data-slot="masthead"]')!.nextElementSibling as HTMLElement
    expect(classTokens(body)).toEqual(
      expect.arrayContaining(["max-md:pt-4", "max-md:pb-7"]),
    )
  })

  // Issue 117: the source column (back control and card) carries the phone top 20 and gap 18 on the argument page.
  it("Argument · Reading results and found · Phone: source column top 20, claims in the dialog gap 16", async () => {
    renderPage("#/arguments/7")
    await screen.findByRole("region", { name: "Claims" })
    const column = document.querySelector('[data-slot="source-column"]') as HTMLElement
    expect(classTokens(column)).toEqual(expect.arrayContaining(["max-md:pt-5", "pt-[22px]", "gap-[18px]"]))
    const workspace = document.querySelector('[data-slot="claim-workspace"]') as HTMLElement
    expect(classTokens(workspace)).toContain("gap-4")
    expect(classTokens(workspace)).not.toContain("gap-6")
  })
})
