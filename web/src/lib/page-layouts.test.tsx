import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen, fireEvent } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { BOOKMARK_ROWS } from "@/test/api-fixtures"
import { json, stubApi } from "@/test/fake-api"

// Snapshot of the class strings the pages render, taken at HEAD before the layouts moved into one map. Each string is
// the element's full class attribute as the browser would see it. Viewport does not change these strings (the max-md
// and md variants are classes, not media-dependent markup), except where noted.

const SNAPSHOT = {
  shell: "mx-auto flex box-content max-w-[1240px] flex-col gap-6 max-md:px-5 md:px-0 pb-9",
  listColumn: "flex flex-col gap-4 pt-6 max-md:pt-[28px] max-md:gap-[22px] md:mx-auto md:w-[948px] md:max-w-[calc(100%-80px)]",
  formColumn: "flex flex-col gap-3 pt-6 max-md:pt-[28px] max-md:gap-[22px] md:mx-auto md:w-[810px] md:max-w-[calc(100%-80px)]",
  bookmarksColumn: "flex flex-col gap-4 pt-6 max-md:gap-5 md:mx-auto md:w-[1080px] md:max-w-[calc(100%-80px)]",
  settingsColumn: "flex flex-col gap-5 pt-6 md:mx-auto md:w-[860px] md:max-w-[calc(100%-80px)]",
  argumentWithPaneClosed: "flex flex-col gap-6 pt-6 max-md:pt-5 md:mx-auto md:w-[882px] md:max-w-[calc(100%-80px)]",
  argumentWithPaneOpen: "flex flex-col gap-6 pt-6 max-md:pt-5",
  claimsInlinePaneOpen: "flex min-w-0 flex-1 flex-col gap-[15px] px-8 pt-6 pb-10",
  claimsInlinePaneClosed: "flex min-w-0 flex-1 flex-col gap-[15px] px-8 pt-6 pb-10 md:px-0",
  claimsDialog: "flex min-w-0 flex-1 flex-col gap-4",
  readingPane: "w-[448px] shrink-0 border-l border-parchment-rule",
} as const

const SETTINGS = {
  stages: {
    structure: { model: "anthropic:claude-haiku-5-5", effort: "low" },
    plan: { model: "anthropic:claude-haiku-5-5", effort: "low" },
    select: { model: "anthropic:claude-sonnet-5-5", effort: "medium" },
  },
  models: ["anthropic:claude-haiku-5-5", "anthropic:claude-sonnet-5-5"],
}

const ARGUMENT = {
  id: 7,
  title: "Coffee improves focus",
  text: "Coffee improves focus.",
  claims: [{ id: "1", text: "Coffee improves focus.", evidence: "source", note: "", recency: "either" }],
}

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

function renderApp(hash: string, width = 1280) {
  setViewport(width)
  window.location.hash = hash
  stubApi({
    "GET /api/bookmarks": () => json(BOOKMARK_ROWS),
    "GET /api/arguments": () => json([]),
    "GET /api/arguments/:id": () => json(ARGUMENT),
    "GET /api/settings": () => json(SETTINGS),
    // A search that never resolves keeps the reading pane open in its searching state.
    "POST /api/claims/:id/reading": () => new Promise(() => {}),
  })
  render(
    <TooltipProvider>
      <App />
    </TooltipProvider>,
  )
}

// The page's content root: the first element inside the shell's main.
const pageRoot = () => (document.querySelector("main") as HTMLElement).firstElementChild as HTMLElement
const claimWorkspace = () => document.querySelector('[data-slot="claim-workspace"]') as HTMLElement
const classOf = (el: Element | null | undefined) => el?.getAttribute("class") ?? ""

afterEach(() => {
  cleanup()
  delete (window as { matchMedia?: unknown }).matchMedia
  window.location.hash = ""
})

describe("page layout classes: snapshot at HEAD", () => {
  it("shell", async () => {
    renderApp("#/arguments")
    await screen.findByRole("heading", { name: "Arguments" })
    expect(classOf(document.querySelector("main"))).toBe(SNAPSHOT.shell)
  })

  it("Arguments list", async () => {
    renderApp("#/arguments")
    await screen.findByRole("heading", { name: "Arguments" })
    expect(classOf(pageRoot())).toBe(SNAPSHOT.listColumn)
  })

  it("New Argument", () => {
    renderApp("#/arguments/new")
    expect(classOf(pageRoot())).toBe(SNAPSHOT.formColumn)
  })

  it("Bookmarks", async () => {
    renderApp("#/bookmarks")
    await screen.findByRole("heading", { name: "Bookmarks" })
    expect(classOf(pageRoot())).toBe(SNAPSHOT.bookmarksColumn)
  })

  it("Settings", async () => {
    renderApp("#/settings")
    await screen.findByRole("heading", { name: "Settings" })
    expect(classOf(pageRoot())).toBe(SNAPSHOT.settingsColumn)
  })

  it("Argument with the pane closed, and its claim workspace", async () => {
    renderApp("#/arguments/7")
    await screen.findByRole("region", { name: "Claims" })
    expect(classOf(pageRoot())).toBe(SNAPSHOT.argumentWithPaneClosed)
    expect(classOf(claimWorkspace())).toBe(SNAPSHOT.claimsInlinePaneClosed)
  })

  it("Argument with the pane open (desktop): article, claim workspace and pane", async () => {
    renderApp("#/arguments/7", 1280)
    fireEvent.click(await screen.findByRole("button", { name: "Find reading →" }))
    await screen.findByRole("complementary", { name: "Reading" })
    expect(classOf(pageRoot())).toBe(SNAPSHOT.argumentWithPaneOpen)
    expect(classOf(claimWorkspace())).toBe(SNAPSHOT.claimsInlinePaneOpen)
    expect(classOf(screen.getByRole("complementary", { name: "Reading" }).parentElement)).toBe(SNAPSHOT.readingPane)
  })

  it("Argument with the pane open (phone): claim workspace in the dialog presentation", async () => {
    renderApp("#/arguments/7", 390)
    fireEvent.click(await screen.findByRole("button", { name: "Find reading →" }))
    await screen.findByText("Searching OpenAlex…")
    expect(classOf(claimWorkspace())).toBe(SNAPSHOT.claimsDialog)
  })
})
