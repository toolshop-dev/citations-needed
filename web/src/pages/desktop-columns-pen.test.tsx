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
// The home's masthead is its own full-width section above the home column, so the home column is found by its composer.
const homeColumn = () => document.querySelector('[data-slot="argument-composer"]')!.closest("section") as HTMLElement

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
        select: { model: "anthropic:claude-haiku-5-5", effort: "medium" },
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
    renderPage("#/bookmarks")
    await waitFor(() => expect(document.querySelector("main")?.firstElementChild).toBeTruthy())
    const tokens = classTokens(document.querySelector("main") as HTMLElement)
    expect(tokens).toEqual(expect.arrayContaining(["max-md:px-5", "md:px-0"]))
    expect(tokens).not.toContain("px-5")
  })
})

describe("pen: each desktop content column fills the content column beside the sidebar, with 40 px side padding", () => {
  const FILLS = ["md:mx-auto", "md:w-full", "md:max-w-[calc(100%-80px)]"]

  it("Arguments · List · Desktop (Full-width list M04Y1p): full-bleed, no fixed width", async () => {
    renderPage("#/arguments/all")
    await screen.findByRole("heading", { name: "All arguments" })
    for (const f of FILLS) expect(classTokens(pageRoot())).not.toContain(f)
    expect(hasFixedWidth(classTokens(pageRoot()))).toBe(false)
  })

  it("Arguments · Home · Desktop (AwZsr): a fixed 760 px track, centred", async () => {
    renderPage("#/arguments")
    await screen.findByRole("heading", { name: "Make your case." })
    expect(classTokens(homeColumn())).toEqual(expect.arrayContaining(["md:mx-auto", "md:w-[760px]", "md:max-w-[calc(100%-80px)]"]))
    expect(classTokens(homeColumn())).not.toContain("md:w-full")
  })

  // The bookmarks page is full-bleed in the pen, so its column has no fixed width and no side cap: none of the fills
  // above apply. Its masthead carries the 40 px desktop sides (checked in the inset test below).
  it("Bookmarks · Desktop: full-bleed, no fixed width, and none of the centred-column fills", async () => {
    renderPage("#/bookmarks")
    await screen.findByRole("heading", { name: "Bookmarks" })
    for (const f of FILLS) expect(classTokens(pageRoot())).not.toContain(f)
    expect(hasFixedWidth(classTokens(pageRoot()))).toBe(false)
    expect(classTokens(pageRoot())).not.toContain("md:w-full")
  })

  it("Settings · Desktop: full-bleed, no fixed width", async () => {
    renderPage("#/settings")
    await screen.findByRole("heading", { name: "Model settings" })
    for (const f of FILLS) expect(classTokens(pageRoot())).not.toContain(f)
    expect(hasFixedWidth(classTokens(pageRoot()))).toBe(false)
  })

  // Issue 117: the argument page is the 882 px column no more. Its source column is half the row (HSSc8's 684 px of 1368), and
  // the claims fill the rest.
  it("Argument · Workspace · Desktop with the pane closed: source column half the row, claims fill the rest", async () => {
    renderPage("#/arguments/7")
    await screen.findByRole("region", { name: "Claims" })
    const column = document.querySelector('[data-slot="source-column"]') as HTMLElement
    expect(classTokens(column)).toContain("lg:w-[50cqw]")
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

// Horizontal padding a rendered element gets at the given viewport width, read from its class tokens. Only the
// unprefixed token and the one for the active breakpoint apply (max-md at phone, md at desktop), as they do in the browser.
const SPACE_PX: Record<string, number> = { "0": 0, "3": 12, "4": 16, "5": 20, "6": 24, "8": 32, "9": 36, "10": 40 }
const spacePx = (value: string) => {
  const arbitrary = /^\[(\d+)px\]$/.exec(value)
  return arbitrary ? Number(arbitrary[1]) : (SPACE_PX[value] ?? null)
}
function sideInset(el: Element, width: number): { left: number; right: number } {
  const scope = width < 768 ? "max-md:" : "md:"
  const tokens = classTokens(el)
  let left = 0
  let right = 0
  for (const prefix of ["", scope]) {
    for (const kind of ["p", "px", "pl", "pr"]) {
      for (const token of tokens) {
        if (!token.startsWith(prefix + kind + "-")) continue
        // A bare "p-" or "px-" under no prefix must not match a prefixed token of the other breakpoint.
        if (prefix === "" && /^(max-md|md):/.test(token)) continue
        const value = spacePx(token.slice(prefix.length + kind.length + 1))
        if (value === null) continue
        if (kind === "p" || kind === "px") {
          left = value
          right = value
        }
        if (kind === "pl") left = value
        if (kind === "pr") right = value
      }
    }
  }
  return { left, right }
}
// Summed over the element and its ancestors up to the shell's main, as the browser lays the content out.
function insetFromMain(el: Element, width: number): { left: number; right: number } {
  let left = 0
  let right = 0
  for (let node: Element | null = el; node && node.tagName !== "BODY"; node = node.parentElement) {
    const inset = sideInset(node, width)
    left += inset.left
    right += inset.right
    if (node.tagName === "MAIN") break
  }
  return { left, right }
}

function setViewport(width: number) {
  window.matchMedia = ((query: string) => {
    const max = /max-width:\s*(\d+)px/.exec(query)
    const min = /min-width:\s*(\d+)px/.exec(query)
    const matches = max ? width <= Number(max[1]) : min ? width >= Number(min[1]) : false
    return { matches, media: query, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }
  }) as unknown as typeof window.matchMedia
}

// The bookmarks masthead and the list below it, rendered by App inside the shell. The shell gives 20 px on each side at
// phone; the page must not add a second 20 px, so the total inset is 20 px on each side (the pen's BCwSg).
describe("pen: the bookmarks page's total side inset, through the shell", () => {
  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia
  })

  it("phone: the masthead and the list each sit 20 px from the edge, once", async () => {
    setViewport(390)
    renderPage("#/bookmarks")
    const title = await screen.findByRole("heading", { level: 1, name: "Bookmarks" })
    const inset = title.parentElement as HTMLElement
    const masthead = title.closest('[data-slot="masthead"]') as HTMLElement
    const body = masthead.nextElementSibling as HTMLElement
    expect(insetFromMain(inset, 390)).toEqual({ left: 20, right: 20 })
    expect(insetFromMain(body, 390)).toEqual({ left: 20, right: 20 })
    // The rule spans the full width, so the masthead itself adds no side padding; the inset block does.
    expect(sideInset(masthead, 390)).toEqual({ left: 0, right: 0 })
  })

  it("desktop: the masthead sits 40 px from the content column's edges, from the shell's md:px-0", async () => {
    setViewport(1280)
    renderPage("#/bookmarks")
    const title = await screen.findByRole("heading", { level: 1, name: "Bookmarks" })
    expect(insetFromMain(title.parentElement as HTMLElement, 1280)).toEqual({ left: 40, right: 40 })
  })
})

// Issue 200: the masthead's sides are applied once (20 px phone, 40 px desktop) and its rule runs edge to edge.
describe("pen: each masthead page pads once, and the rule runs edge to edge", () => {
  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia
  })

  it.each([
    ["#/arguments", "Make your case.", 390, 20],
    ["#/arguments/all", "All arguments", 390, 20],
    ["#/arguments/all", "All arguments", 1280, 40],
    ["#/settings", "Model settings", 390, 20],
    ["#/settings", "Model settings", 1280, 40],
  ] as const)("%s (%s) at %i: %i px", async (hash, name, width, side) => {
    setViewport(width)
    renderPage(hash)
    const title = await screen.findByRole("heading", { level: 1, name })
    const inner = title.parentElement as HTMLElement
    expect(insetFromMain(inner, width)).toEqual({ left: side, right: side })
    // Nothing outside the block that carries the rule is inset.
    expect(insetFromMain(inner.parentElement as HTMLElement, width)).toEqual({ left: 0, right: 0 })
  })
})
