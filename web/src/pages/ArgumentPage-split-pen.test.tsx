import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { cleanup, render, screen, within } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { ReadingWorkspace } from "@/components/design/reading-pane"
import { BOOKMARK_ROWS } from "@/test/api-fixtures"
import { json, stubApi } from "@/test/fake-api"

// Issue 117. Pen: Argument Workspace · Source and claims (HSSc8) and Reading · Source overlay · Desktop (UhWnC).
// The source column (684 px) holds the source argument card. The masthead above the split holds the breadcrumb back to the
// list (issue 204), in place of the old "←  Arguments" link (EbQOa).
// The claim workspace (Claims foreground, padding [28,28,32,28], gap 15) holds the Claims area, beside the source column.
// Phone, and below 1024 px (issue 204): the source column stacks above the claims in one column.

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

// The way back to the list is the masthead's breadcrumb above the split (issue 204), not a link in the source column.
const backLink = () => within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByRole("link", { name: "Arguments" })

describe("pen: the source column holds the argument card, beside the claim workspace", () => {
  it("puts the argument card inside the source column, with the back link in the masthead above the split", async () => {
    renderArgument(1280)
    const claims = await screen.findByRole("region", { name: "Claims" })
    const column = document.querySelector('[data-slot="source-column"]') as HTMLElement
    expect(column).not.toBeNull()
    const card = column.querySelector('[data-slot="source-argument-card"]') as HTMLElement
    expect(card).not.toBeNull()
    expect(within(column).queryByRole("link")).toBeNull()
    expect(backLink().getAttribute("href")).toBe("#/arguments")
    expect(backLink().compareDocumentPosition(column) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(column.contains(claims)).toBe(false)
    expect((await claimWorkspace()).contains(column)).toBe(false)
  })

  // Issue 117: the claims take the HSSc8 padding [28,28,32,28] and gap 15 (top, inset, bottom).
  it("gives the claim workspace the padding [28,28,32,28] and gap 15", async () => {
    renderArgument(1280)
    const tokens = classTokens(await claimWorkspace())
    expect(tokens).toEqual(expect.arrayContaining(["pt-[28px]", "px-[28px]", "pb-8", "gap-[15px]"]))
  })

  it("keeps the reading pane beside the claim workspace, not inside it", () => {
    render(<ReadingWorkspace source={<div>source</div>} tree={<div>tree</div>} pane={<div>pane</div>} paneOpen presentation="inline" />)
    const workspace = screen.getByText("tree").closest<HTMLElement>('[data-slot="claim-workspace"]') as HTMLElement
    expect(workspace).not.toBeNull()
    expect(within(workspace).queryByText("pane")).toBeNull()
  })

  it("on phone the source column stacks above the Claims area in one column, under the masthead", async () => {
    renderArgument(390)
    const workspace = await claimWorkspace()
    const column = document.querySelector('[data-slot="source-column"]') as HTMLElement
    const card = column.querySelector('[data-slot="source-argument-card"]') as HTMLElement
    expect(card).not.toBeNull()
    expect(backLink().compareDocumentPosition(column) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(column.compareDocumentPosition(workspace) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  // Issue 204: every workspace carries the page masthead, titled with the argument's stored title. The Claims area is the h2.
  it("titles the masthead with the argument's stored title, and the Claims area is the only h2", async () => {
    renderArgument(1280)
    await claimWorkspace()
    const title = screen.getByRole("heading", { level: 1, name: ARGUMENT.title })
    expect(classTokens(title)).toEqual(expect.arrayContaining(["text-[30px]", "md:text-[38px]", "font-medium"]))
    expect(screen.getByRole("heading", { level: 2, name: "Claims" })).toBeTruthy()
  })
})
