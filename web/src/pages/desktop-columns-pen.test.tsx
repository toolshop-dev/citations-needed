import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { ReadingWorkspace } from "@/components/design/reading-pane"
import { BOOKMARK_ROWS } from "@/test/api-fixtures"
import { json, stubApi } from "@/test/fake-api"

// Desktop Layout frames are 1440 wide, each with the Desktop sidebar beside the content column (248 expanded, 72 collapsed).
// A desktop content column has no fixed width: it fills the content column beside the sidebar, centred, with 40 px of side
// padding on each side (md:w-full, md:max-w-[calc(100%-80px)] and md:mx-auto). The pen's 948, 810, 1080, 860 and 882 columns were
// centred with no sidebar and are not used.

const ARGUMENT = {
  id: 7,
  title: "Coffee improves focus",
  text: "Coffee improves focus.",
  claims: [{ id: "1", text: "Coffee improves focus.", evidence: "source", note: "", recency: "either" }],
}

const classTokens = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)

// The page's content root: the first element inside the shell's main.
const pageRoot = () => (document.querySelector("main") as HTMLElement).firstElementChild as HTMLElement

function renderPage(hash: string) {
  window.location.hash = hash
  stubApi({
    "GET /api/bookmarks": () => json(BOOKMARK_ROWS),
    "GET /api/session": () => json({ status: "ok" }),
    "GET /api/arguments": () => json([]),
    "GET /api/arguments/:id": () => json(ARGUMENT),
    "GET /api/settings": () => json({
      stages: {
        structure: { model: "anthropic:claude-haiku-5-5", effort: "low" },
        plan: { model: "anthropic:claude-haiku-5-5", effort: "low" },
        select: { model: "anthropic:claude-sonnet-5-5", effort: "medium" },
      },
      models: ["anthropic:claude-haiku-5-5", "anthropic:claude-sonnet-5-5"],
    }),
  })
  render(
    <TooltipProvider>
      <App />
    </TooltipProvider>,
  )
}

afterEach(() => {
  cleanup()
  window.location.hash = ""
})

// No token in the list is a fixed desktop width: the column fills the content column.
const hasFixedWidth = (tokens: string[]) => tokens.some((token) => /^(md:)?w-\[/.test(token))

describe("pen: the shell has no side padding on desktop, and keeps 20 px on phone", () => {
  it("pads the shell 20 px on phone only", async () => {
    renderPage("#/arguments")
    await waitFor(() => expect(document.querySelector("main")?.firstElementChild).toBeTruthy())
    const tokens = classTokens(document.querySelector("main") as HTMLElement)
    expect(tokens).toEqual(expect.arrayContaining(["max-md:px-5", "md:px-0"]))
    expect(tokens).not.toContain("px-5")
  })
})

describe("pen: each desktop content column fills the content column beside the sidebar, with 40 px side padding", () => {
  const FILLS = ["md:mx-auto", "md:w-full", "md:max-w-[calc(100%-80px)]"]

  it("Arguments · List · Desktop (Full-width list M04Y1p): no fixed width", async () => {
    renderPage("#/arguments/all")
    await screen.findByRole("heading", { name: "Arguments" })
    expect(classTokens(pageRoot())).toEqual(expect.arrayContaining(FILLS))
    expect(hasFixedWidth(classTokens(pageRoot()))).toBe(false)
  })

  it("Arguments · Home · Desktop (AwZsr): a fixed 760 px track, centred", async () => {
    renderPage("#/arguments")
    await screen.findByRole("heading", { name: "Make your case." })
    expect(classTokens(pageRoot())).toEqual(expect.arrayContaining(["md:mx-auto", "md:w-[760px]", "md:max-w-[calc(100%-80px)]"]))
    expect(classTokens(pageRoot())).not.toContain("md:w-full")
  })

  // The bookmarks page is full-bleed in the pen: its masthead and list carry the 40 px side padding, not the column.
  it("Bookmarks · Desktop: no fixed width and no side cap", async () => {
    renderPage("#/bookmarks")
    await screen.findByRole("heading", { name: "Bookmarks" })
    expect(hasFixedWidth(classTokens(pageRoot()))).toBe(false)
    expect(classTokens(pageRoot())).not.toContain("md:w-full")
  })

  it("Settings · Desktop: no fixed width", async () => {
    renderPage("#/settings")
    await screen.findByRole("heading", { name: "Model settings" })
    expect(classTokens(pageRoot())).toEqual(expect.arrayContaining(FILLS))
    expect(hasFixedWidth(classTokens(pageRoot()))).toBe(false)
  })

  // Issue 117: the argument page is the 882 px column no more. Its source column is half the row (HSSc8's 684 px of 1368), and
  // the claims fill the rest.
  it("Argument · Workspace · Desktop with the pane closed: source column half the row, claims fill the rest", async () => {
    renderPage("#/arguments/7")
    await screen.findByRole("region", { name: "Claims" })
    const column = document.querySelector('[data-slot="source-column"]') as HTMLElement
    expect(classTokens(column)).toContain("md:w-[50cqw]")
    expect(classTokens(column)).not.toContain("md:mx-auto")
    const workspace = document.querySelector('[data-slot="claim-workspace"]') as HTMLElement
    expect(classTokens(workspace)).toEqual(expect.arrayContaining(["flex-1", "min-w-0"]))
    expect(classTokens(workspace)).not.toContain("md:px-0")
  })
})

describe("pen: the split keeps the claim workspace at the sides and the 476 px pane", () => {
  it("with the pane open the claim workspace keeps its 28 px sides and no column cap is needed", () => {
    const { container } = render(
      <ReadingWorkspace
        paneOpen
        presentation="inline"
        source={<div>source</div>}
        tree={<div>claims</div>}
        pane={<aside aria-label="Reading">pane</aside>}
      />,
    )
    const workspace = container.querySelector('[data-slot="claim-workspace"]') as HTMLElement
    expect(classTokens(workspace)).toEqual(expect.arrayContaining(["px-[28px]", "pt-[28px]", "pb-8", "gap-[15px]"]))
    expect(classTokens(workspace)).not.toContain("md:px-0")
    expect(container.querySelector("aside[aria-label='Reading']")?.parentElement?.className).toContain("w-[476px]")
  })
})
