import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { ReadingWorkspace } from "@/components/design/reading-pane"
import { BOOKMARK_ROWS } from "@/test/api-fixtures"
import { json, stubApi } from "@/test/fake-api"

// Pen desktop frames are 1240 wide, centred. Each content column is centred at its own fixed width, with 40 px of
// side padding on the frame (so the column never reaches the edge at narrower widths: max-width calc(100% - 80px)).
//   Arguments · List / Empty / Loading / Error · Desktop (s7AAOs, y1aeYq, GcCW2, FgpZk): column 948, x 146.
//   New Argument · draft · Desktop (JVztI): column 810, x 215.
//   Bookmarks · selected / unselected · Desktop (xiPHw, OB5NA): column 1080, x 80.
//   Settings · Desktop (P0QAMy): column 860, x 190.
//   Argument · found / Structuring / no claims / error · Desktop (mF11N, Xu31M, hueZW, yeH2y): column 882, x 179.
//   Argument · Reading results / Reading · Desktop (A4jsw5, poUKu, rPpkE, NQwT9): no side padding, full 1240 split
//   (claim workspace 792 with padding 32 at the sides, reading pane 448 at x 792).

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

describe("pen: the shell is the 1240 px frame with no side padding on desktop, and keeps 20 px on phone", () => {
  it("pads the shell 20 px on phone only", async () => {
    renderPage("#/arguments")
    await waitFor(() => expect(document.querySelector("main")?.firstElementChild).toBeTruthy())
    const tokens = classTokens(document.querySelector("main") as HTMLElement)
    expect(tokens).toEqual(expect.arrayContaining(["max-md:px-5", "md:px-0"]))
    expect(tokens).not.toContain("px-5")
  })
})

describe("pen: each desktop content column has its frame's width, centred, with 40 px side padding", () => {
  it("Arguments · List · Desktop: column 948", async () => {
    renderPage("#/arguments")
    await screen.findByRole("heading", { name: "Arguments" })
    expect(classTokens(pageRoot())).toEqual(
      expect.arrayContaining(["md:mx-auto", "md:w-[948px]", "md:max-w-[calc(100%-80px)]"]),
    )
  })

  it("New Argument · draft · Desktop: column 810", async () => {
    renderPage("#/arguments/new")
    await waitFor(() => expect(document.querySelector("main")?.firstElementChild).toBeTruthy())
    expect(classTokens(pageRoot())).toEqual(
      expect.arrayContaining(["md:mx-auto", "md:w-[810px]", "md:max-w-[calc(100%-80px)]"]),
    )
  })

  it("Bookmarks · Desktop: column 1080", async () => {
    renderPage("#/bookmarks")
    await screen.findByRole("heading", { name: "Bookmarks" })
    expect(classTokens(pageRoot())).toEqual(
      expect.arrayContaining(["md:mx-auto", "md:w-[1080px]", "md:max-w-[calc(100%-80px)]"]),
    )
  })

  it("Settings · Desktop: column 860", async () => {
    renderPage("#/settings")
    await screen.findByRole("heading", { name: "Model settings" })
    expect(classTokens(pageRoot())).toEqual(
      expect.arrayContaining(["md:mx-auto", "md:w-[860px]", "md:max-w-[calc(100%-80px)]"]),
    )
  })

  it("Argument · found · Desktop with the pane closed: column 882, no inset inside the column", async () => {
    renderPage("#/arguments/7")
    await screen.findByRole("region", { name: "Claims" })
    expect(classTokens(pageRoot())).toEqual(
      expect.arrayContaining(["md:mx-auto", "md:w-[882px]", "md:max-w-[calc(100%-80px)]"]),
    )
    const workspace = document.querySelector('[data-slot="claim-workspace"]') as HTMLElement
    expect(classTokens(workspace)).toContain("md:px-0")
  })

})

describe("pen: the split keeps the claim workspace at the sides and the 448 px pane", () => {
  it("with the pane open the claim workspace keeps its 32 px sides and no column cap is needed", () => {
    const { container } = render(
      <ReadingWorkspace paneOpen presentation="inline" tree={<div>claims</div>} pane={<aside aria-label="Reading">pane</aside>} />,
    )
    const workspace = container.querySelector('[data-slot="claim-workspace"]') as HTMLElement
    expect(classTokens(workspace)).toEqual(expect.arrayContaining(["px-8", "pt-6", "pb-10", "gap-[15px]"]))
    expect(classTokens(workspace)).not.toContain("md:px-0")
    expect(container.querySelector("aside[aria-label='Reading']")?.parentElement?.className).toContain("w-[448px]")
  })
})
