import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { cleanup, render, screen, within } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { ReadingWorkspace } from "@/components/design/reading-pane"
import { BOOKMARK_ROWS } from "@/test/api-fixtures"
import { json, stubApi } from "@/test/fake-api"

// Pen: Argument · Reading results · Desktop (A4jsw5). The split workspace holds the claim workspace (D8kM7, 792 wide,
// padding [24,32,40,32], gap 15) and the reading pane (KDXMp) as siblings. The claim workspace holds the back control
// "←  Arguments" (y8OFmo), the argument card (y0tc5) and the Claims area (ZMKN1), in that order.
// Pen: Argument · Found · Phone (AgZew): the back control, the argument card and the Claims area stack in one column.

const CLAIMS = [
  { id: "1", text: "Coffee improves focus.", evidence: "source", note: "", recency: "either" },
  { id: "2", text: "Caffeine blocks adenosine.", evidence: "statistic", note: "", recency: "either" },
]
const ARGUMENT = { id: 7, title: "Coffee improves focus", text: "Coffee improves focus.\nCaffeine blocks adenosine.", claims: CLAIMS }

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

function renderArgument(width: number) {
  setViewport(width)
  window.location.hash = "#/arguments/7"
  stubApi({
    "GET /api/bookmarks": () => json(BOOKMARK_ROWS),
    "GET /api/session": () => json({ status: "ok" }),
    "GET /api/arguments/:id": () => json(ARGUMENT),
  })
  render(
    <TooltipProvider>
      <App />
    </TooltipProvider>,
  )
}

async function claimWorkspace(): Promise<HTMLElement> {
  const claims = await screen.findByRole("region", { name: "Claims" })
  const workspace = claims.closest<HTMLElement>('[data-slot="claim-workspace"]')
  if (!workspace) throw new Error("no claim workspace around the Claims area")
  return workspace
}

beforeEach(() => {
  window.location.hash = ""
})

afterEach(() => {
  cleanup()
  delete (window as { matchMedia?: unknown }).matchMedia
  window.location.hash = ""
})

describe("pen: the claim workspace holds the back control and the argument card", () => {
  it("puts the back control and the argument card inside the claim workspace, above the Claims area", async () => {
    renderArgument(1280)
    const workspace = await claimWorkspace()
    const back = within(workspace).getByRole("link", { name: /←\s+Arguments/ })
    const card = workspace.querySelector('[data-slot="source-argument-card"]') as HTMLElement
    expect(card).not.toBeNull()
    const claims = within(workspace).getByRole("region", { name: "Claims" })
    expect(back.getAttribute("href")).toBe("#/arguments")
    expect(back.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(card.compareDocumentPosition(claims) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("gives the claim workspace the pen's padding [24,32,40,32] and gap 15", async () => {
    renderArgument(1280)
    const tokens = classTokens(await claimWorkspace())
    expect(tokens).toEqual(expect.arrayContaining(["pt-6", "px-8", "pb-10", "gap-[15px]"]))
  })

  it("keeps the reading pane beside the claim workspace, not inside it", () => {
    render(<ReadingWorkspace tree={<div>tree</div>} pane={<div>pane</div>} paneOpen presentation="inline" />)
    const workspace = screen.getByText("tree").closest<HTMLElement>('[data-slot="claim-workspace"]') as HTMLElement
    expect(workspace).not.toBeNull()
    expect(within(workspace).queryByText("pane")).toBeNull()
  })

  it("on phone the back control, the argument card and the Claims area stack in one column", async () => {
    renderArgument(390)
    const workspace = await claimWorkspace()
    const back = within(workspace).getByRole("link", { name: /←\s+Arguments/ })
    const card = workspace.querySelector('[data-slot="source-argument-card"]') as HTMLElement
    expect(back.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("has no argument title above the split: the pen shows no h1, only the Claims title", async () => {
    renderArgument(1280)
    await claimWorkspace()
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull()
    expect(screen.getByRole("heading", { level: 2, name: "Claims" })).toBeTruthy()
  })
})
