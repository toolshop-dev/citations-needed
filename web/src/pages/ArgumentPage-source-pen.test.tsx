import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { BOOKMARK_ROWS } from "@/test/api-fixtures"
import { json, stubApi } from "@/test/fake-api"

// Issue 117. Pen: Argument Workspace · Source and claims (HSSc8) and Reading · Source overlay · Desktop (UhWnC).
// At 1440 px with the 72 px sidebar the content is 1368 px wide. The pen's widths are shares of that row, so they scale:
//   Closed: source column half the row (the pen's 684 px), claims fill the rest.
//   Reading: source visible track a third of the row (the pen's 446 px) with the half-row source clipped inside it,
//   claims fill, reading pane 35% of the row capped at 476 px.
// jsdom has no layout engine, so the widths are checked as the classes that set them.

const CLAIMS = [
  { id: "1", text: "Coffee improves focus.", evidence: "source", note: "", recency: "either" },
  { id: "2", text: "Caffeine blocks adenosine.", evidence: "statistic", note: "", recency: "either" },
]
const ARGUMENT = { id: 7, title: "Coffee improves focus", text: "Coffee improves focus.\nCaffeine blocks adenosine.", claims: CLAIMS }

const classTokens = (el: Element | null | undefined) => (el?.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)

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

function renderArgument(width: number, hash = "#/arguments/7") {
  setViewport(width)
  window.location.hash = hash
  stubApi({
    "GET /api/bookmarks": () => json(BOOKMARK_ROWS),
    "GET /api/session": () => json({ status: "ok" }),
    "GET /api/arguments": () => json([]),
    "GET /api/arguments/:id": () => json(ARGUMENT),
    "GET /api/settings": () => json({}),
    // A search that never resolves keeps the reading pane open in its searching state.
    "POST /api/claims/:id/reading": () => new Promise(() => {}),
  })
  render(
    <TooltipProvider>
      <App />
    </TooltipProvider>,
  )
}

const sourceColumn = () => document.querySelector<HTMLElement>('[data-slot="source-column"]')
const sourceTrack = () => document.querySelector<HTMLElement>('[data-slot="source-track"]')
const claimWorkspace = () => document.querySelector<HTMLElement>('[data-slot="claim-workspace"]')
const readingPaneWrapper = () => screen.getByRole("complementary", { name: "Reading" }).parentElement as HTMLElement
// The way back to the list is the masthead's breadcrumb (issue 204), not a link in the source column.
const backLink = () => within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByRole("link", { name: "Arguments" })

async function openFirstReading() {
  fireEvent.click((await screen.findAllByRole("button", { name: "Find reading →" }))[0])
  await screen.findByRole("complementary", { name: "Reading" })
}

afterEach(() => {
  cleanup()
  delete (window as { matchMedia?: unknown }).matchMedia
  window.location.hash = ""
})

describe("issue 117: the source argument sits in a source column, not in the claim workspace", () => {
  it("puts the source card and the SOURCE ARGUMENT label inside the source column, and the back link in the masthead", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    const column = sourceColumn()
    expect(column).not.toBeNull()
    expect(column!.querySelector('[data-slot="source-argument-card"]')).not.toBeNull()
    expect(within(column!).getByText("SOURCE ARGUMENT")).toBeTruthy()
    expect(within(column!).queryByRole("link")).toBeNull()
    expect(backLink().getAttribute("href")).toBe("#/arguments")
    expect(backLink().closest('[data-slot="claim-workspace"]')).toBeNull()
  })
})

describe("issue 117: desktop closed state", () => {
  it("gives the source column half the row and lets the claims fill the rest", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    expect(classTokens(sourceColumn())).toEqual(expect.arrayContaining(["lg:w-[50cqw]", "bg-parchment-sheet"]))
    expect(classTokens(claimWorkspace())).toEqual(expect.arrayContaining(["flex-1", "min-w-0", "bg-parchment-paper", "border-l"]))
    expect(classTokens(claimWorkspace())).not.toContain("lg:shadow-[-6px_0_16px_#33251720]")
    // The source column sits in the track, and the track and the claim workspace share the row.
    expect(sourceColumn()!.parentElement).toBe(sourceTrack())
    expect(sourceTrack()!.parentElement).toBe(claimWorkspace()!.parentElement)
  })
})

describe("issue 117: desktop reading state", () => {
  it("clips the half-row source column to a third-of-row track, with the claims filling, a shadow, and a 35% pane capped at 476 px", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    await openFirstReading()
    expect(classTokens(sourceTrack())).toEqual(expect.arrayContaining(["lg:w-[33cqw]", "lg:overflow-hidden"]))
    expect(sourceTrack()!.contains(sourceColumn())).toBe(true)
    expect(classTokens(sourceColumn())).toContain("lg:w-[50cqw]")
    expect(classTokens(claimWorkspace())).toEqual(expect.arrayContaining(["flex-1", "lg:shadow-[-6px_0_16px_#33251720]"]))
    expect(classTokens(readingPaneWrapper())).toEqual(expect.arrayContaining(["lg:w-[35cqw]", "lg:max-w-[476px]"]))
    expect(sourceTrack()!.contains(claimWorkspace())).toBe(false)
  })
})

describe("issue 117: the pane slides in and the claims keep their open state", () => {
  it("gives the open pane a transform transition to translate-x-0, off for reduced motion", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    await openFirstReading()
    expect(classTokens(readingPaneWrapper())).toEqual(
      expect.arrayContaining(["transition-transform", "translate-x-0", "motion-reduce:transition-none"]),
    )
  })

  it("keeps the same claim row, in the same state, after the pane opens and closes", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    const row = document.querySelector<HTMLElement>('[data-claim-id="1"]')!
    const stateBefore = row.getAttribute("data-state")
    await openFirstReading()
    expect(document.querySelector('[data-claim-id="1"]')).toBe(row)
    fireEvent.click(document.querySelector("[data-close-reading]") as HTMLElement)
    fireEvent.transitionEnd(document.querySelector('[data-slot="pane-slot"]') as HTMLElement)
    expect(screen.queryByRole("complementary", { name: "Reading" })).toBeNull()
    expect(document.querySelector('[data-claim-id="1"]')).toBe(row)
    expect(row.getAttribute("data-state")).toBe(stateBefore)
  })
})

describe("issue 117: the shell does not cap the argument route", () => {
  it("drops the 1240 px cap on the argument route", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    expect(classTokens(document.querySelector("main"))).not.toContain("max-w-[1240px]")
  })

  it("no route is capped at 1240 px now: the list route fills the content column too (#123)", async () => {
    renderArgument(1440, "#/arguments")
    await screen.findByRole("heading", { name: "Make your case." })
    expect(classTokens(document.querySelector("main"))).not.toContain("max-w-[1240px]")
  })
})

describe("issue 117: phone stacks the source column above the claims", () => {
  it("puts the source column in one column above the claims, with no side-by-side split", async () => {
    renderArgument(390)
    await screen.findByRole("region", { name: "Claims" })
    const column = sourceColumn()
    expect(column).not.toBeNull()
    const row = claimWorkspace()!.parentElement as HTMLElement
    expect(classTokens(row)).toContain("max-lg:flex-col")
    expect(sourceTrack()!.compareDocumentPosition(claimWorkspace()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(classTokens(sourceTrack())).not.toContain("md:w-[446px]")
  })

  it("passes the dialog presentation to the source card on phone, with the show-full toggle in the source column", async () => {
    renderArgument(390)
    await screen.findByRole("region", { name: "Claims" })
    expect(within(sourceColumn()!).getByRole("button", { name: /Show full argument/ })).toBeTruthy()
  })

  // The pen's Argument · Reading results · Phone (PMhbh): the reading is the page under the app header, not a dialog. The
  // source and the claims are hidden while it is open, and the masthead reads Argument > Reading.
  it("opens reading as a page on phone, with the claims hidden and the masthead reading Argument > Reading, as in PMhbh", async () => {
    renderArgument(390)
    await screen.findByRole("region", { name: "Claims" })
    fireEvent.click((await screen.findAllByRole("button", { name: "Find reading →" }))[0])
    expect(await screen.findByRole("complementary", { name: "Reading" })).toBeTruthy()
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(sourceTrack()!.hasAttribute("hidden")).toBe(true)
    expect(claimWorkspace()!.hasAttribute("hidden")).toBe(true)
    const crumbs = screen.getByRole("navigation", { name: "Breadcrumb" })
    expect(crumbs.textContent).toBe("ArgumentReading")
  })
})

// Fix round 1 for issue 117. Narrow desktop widths: the widths are shares of the row, the claims keep a 360 px minimum,
// and the row scrolls only below that. The source track animates its width between a half and a third of the row.
describe("issue 117 fix round 1: narrow desktop widths and the claims' move", () => {
  it("keeps the claims at 360 px and scrolls the row only when the window is narrower than that, with no fixed column widths", async () => {
    renderArgument(1024)
    await screen.findByRole("region", { name: "Claims" })
    await openFirstReading()
    const row = claimWorkspace()!.parentElement as HTMLElement
    expect(classTokens(row)).toEqual(expect.arrayContaining(["@container", "lg:overflow-x-auto"]))
    expect(classTokens(claimWorkspace())).toContain("lg:min-w-[360px]")
    expect(classTokens(sourceColumn()).some((t) => /^md:w-\[\d+px\]$/.test(t))).toBe(false)
  })

  it("animates the source track width, with the half-row inner column unchanged, and turns the animation off for reduced motion", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    expect(classTokens(sourceTrack())).toEqual(expect.arrayContaining(["transition-[width]", "motion-reduce:transition-none"]))
    expect(classTokens(sourceColumn())).toContain("lg:w-[50cqw]")
  })
})

// Slide-out on close (brief w1X). The closing pane stays in the same slot, slides out to the right with the closed
// classes, and is removed when the slide ends. Under reduced motion it is removed at once.
describe("issue 117: the pane slides out to the right on close", () => {
  it("keeps the pane rendered and sliding out after paneOpen goes false, before it is removed", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    await openFirstReading()
    fireEvent.click(document.querySelector("[data-close-reading]") as HTMLElement)
    const closing = screen.queryByRole("complementary", { name: "Reading" })
    expect(closing).not.toBeNull()
    expect(classTokens(closing!.parentElement)).toEqual(expect.arrayContaining(["translate-x-full", "transition-transform"]))
  })

  it("removes the closing pane when its slide ends", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    await openFirstReading()
    fireEvent.click(document.querySelector("[data-close-reading]") as HTMLElement)
    fireEvent.transitionEnd(document.querySelector('[data-slot="pane-slot"]') as HTMLElement)
    expect(screen.queryByRole("complementary", { name: "Reading" })).toBeNull()
  })

  it("removes the pane at once on close when reduced motion is preferred", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    await openFirstReading()
    const base = window.matchMedia
    window.matchMedia = ((query: string) =>
      query.includes("prefers-reduced-motion")
        ? { matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} }
        : base(query)) as unknown as typeof window.matchMedia
    fireEvent.click(document.querySelector("[data-close-reading]") as HTMLElement)
    expect(screen.queryByRole("complementary", { name: "Reading" })).toBeNull()
  })
})

// Fix round 2 for issue 117. The pane has a reserved slot as the third child of the row, always present inline; its width
// animates 0 to 476 and back, and its panel slides inside it. The source track is 684 closed (shrink-0, no clip) and
// 446 open (clipped). The exiting content keeps the pane's props with open false (focus hand-back) and is inert.
const rowOf = () => claimWorkspace()!.parentElement as HTMLElement
const paneSlot = () => document.querySelector<HTMLElement>('[data-slot="pane-slot"]')
const panel = () => document.querySelector<HTMLElement>('[data-slot="pane-panel"]')

describe("issue 117 fix round 2: the pane slot and the source track", () => {
  it("keeps the pane slot as the third child of the row, inline, closed and open", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    expect(rowOf().children[1]).toBe(claimWorkspace())
    expect(rowOf().children[2]).toBe(paneSlot())
    await openFirstReading()
    expect(rowOf().children[2]).toBe(paneSlot())
  })

  it("closes the slot to 0 px and animates its width", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    expect(classTokens(paneSlot())).toEqual(expect.arrayContaining(["lg:w-0", "transition-[width]", "motion-reduce:transition-none"]))
  })

  it("opens the slot to 35% of the row, capped at 476 px", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    await openFirstReading()
    expect(classTokens(paneSlot())).toEqual(expect.arrayContaining(["lg:w-[35cqw]", "lg:max-w-[476px]"]))
    expect(classTokens(paneSlot())).toEqual(expect.arrayContaining(["lg:overflow-hidden", "lg:shrink-0"]))
  })

  it("slides the panel in with translate-x-0 when open, under transition-transform, off for reduced motion", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    await openFirstReading()
    expect(classTokens(panel())).toEqual(expect.arrayContaining(["translate-x-0", "transition-transform", "motion-reduce:transition-none"]))
    expect(classTokens(panel())).not.toContain("translate-x-full")
  })

  it("keeps the closing content mounted, sliding out with translate-x-full and inert", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    await openFirstReading()
    fireEvent.click(document.querySelector("[data-close-reading]") as HTMLElement)
    expect(classTokens(panel())).toContain("translate-x-full")
    expect(panel()!.hasAttribute("inert")).toBe(true)
    expect(panel()!.querySelector("aside")).not.toBeNull()
  })

  // Changed in the focus-return fix: focus returns to the claim's row, even when another element had focus before the pane
  // opened. The back link is the fallback only when the row is missing.
  it("returns focus to the claim row, not to the element focused before the pane opened", async () => {
    renderArgument(1440)
    await screen.findByRole("navigation", { name: "Breadcrumb" })
    const opener = backLink()
    opener.focus()
    await openFirstReading()
    fireEvent.click(document.querySelector("[data-close-reading]") as HTMLElement)
    fireEvent.transitionEnd(document.querySelector('[data-slot="pane-slot"]') as HTMLElement)
    expect(document.activeElement).toBe(document.querySelector('[data-claim-id="1"]'))
  })

  it("gives the closed source track half the row and no clip, so the source keeps its full width", async () => {
    renderArgument(1024)
    await screen.findByRole("region", { name: "Claims" })
    const tokens = classTokens(sourceTrack())
    expect(tokens).toEqual(expect.arrayContaining(["lg:w-[50cqw]", "lg:shrink-0"]))
    expect(tokens).not.toContain("lg:overflow-hidden")
    expect(classTokens(rowOf())).toContain("lg:overflow-x-auto")
  })

  it("gives the claims a 360 px minimum on desktop, and they still shrink below the row's width", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    expect(classTokens(claimWorkspace())).toEqual(expect.arrayContaining(["lg:min-w-[360px]", "min-w-0"]))
  })
})

// Focus return (user decision). The Find reading button is replaced by the searching status while its pane is open, so
// it cannot be the element focus returns to. On close, focus goes to the claim's row (the stable element that stays on the
// page), and to the back link when the row is missing.
describe("issue 117: focus returns to a stable element when the pane closes", () => {
  it("returns focus to the claim row when the pane closes, with no pre-focused opener", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    fireEvent.click((await screen.findAllByRole("button", { name: "Find reading →" }))[0])
    await screen.findByRole("complementary", { name: "Reading" })
    fireEvent.click(document.querySelector("[data-close-reading]") as HTMLElement)
    fireEvent.transitionEnd(document.querySelector('[data-slot="pane-slot"]') as HTMLElement)
    expect(document.activeElement).toBe(document.querySelector('[data-claim-id="1"]'))
  })
})

// Issue 117, focus on close: when the user moved focus to another control while the pane was open, closing leaves it there.
describe("issue 117: focus stays where the user left it on close", () => {
  it("keeps focus on the back link when the user moved it there before closing", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    fireEvent.click((await screen.findAllByRole("button", { name: "Find reading →" }))[0])
    await screen.findByRole("complementary", { name: "Reading" })
    const back = backLink()
    back.focus()
    fireEvent.click(document.querySelector("[data-close-reading]") as HTMLElement)
    fireEvent.transitionEnd(document.querySelector('[data-slot="pane-slot"]') as HTMLElement)
    expect(document.activeElement).toBe(back)
  })
})

// Round 4 fixes for issue 117. The source track stays clipped while the pane slides out, and drops the clip when the exit ends.
describe("issue 117: the source track stays clipped through the exit", () => {
  it("keeps lg:overflow-hidden on the track while the pane is exiting, and drops it when the exit ends", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    await openFirstReading()
    fireEvent.click(document.querySelector("[data-close-reading]") as HTMLElement)
    expect(classTokens(sourceTrack())).toContain("lg:overflow-hidden")
    fireEvent.transitionEnd(document.querySelector('[data-slot="pane-slot"]') as HTMLElement)
    expect(classTokens(sourceTrack())).not.toContain("lg:overflow-hidden")
  })
})

// Round 4 fixes for issue 117: the phone dialog's focus returns to the claim row, checked at page level.
describe("issue 117: phone dialog closes and returns focus to the claim row", () => {
  it("closing the phone reading returns focus to the claim row", async () => {
    renderArgument(390)
    await screen.findByRole("region", { name: "Claims" })
    fireEvent.click((await screen.findAllByRole("button", { name: "Find reading →" }))[0])
    await screen.findByRole("complementary", { name: "Reading" })
    const close = document.querySelector("[data-close-reading]") as HTMLElement
    await waitFor(() => expect(document.activeElement).toBe(close))
    fireEvent.click(close)
    await waitFor(() => expect(screen.queryByRole("complementary", { name: "Reading" })).toBeNull())
    expect(document.activeElement).toBe(document.querySelector('[data-claim-id="1"]'))
  })
})

describe("issue 126: the source column has no reveal control", () => {
  it("shows no button in the source column while the reading pane is open: the close is on the pane", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    await openFirstReading()
    expect(screen.queryByRole("button", { name: "Show the full source argument" })).toBeNull()
    expect(within(sourceColumn()!).queryAllByRole("button")).toHaveLength(0)
  })
})

describe("issue 126: the argument workspace fills the viewport and has no shell gutter", () => {
  it("the argument route's shell keeps pb-9 on phone and drops it at md and up (md:pb-0), so the columns reach the desktop bottom edge", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    const main = classTokens(document.querySelector("main"))
    expect(main).toEqual(expect.arrayContaining(["pb-9", "md:pb-0"]))
  })

  it("other routes keep pb-9 on every width, with no md:pb-0", async () => {
    renderArgument(1440, "#/arguments")
    await screen.findByRole("heading", { name: "Make your case." })
    const main = classTokens(document.querySelector("main"))
    expect(main).toContain("pb-9")
    expect(main).not.toContain("md:pb-0")
  })

  it("the open reading pane's slot stretches in the row and its panel fills the slot on desktop", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    await openFirstReading()
    const slot = document.querySelector<HTMLElement>('[data-slot="pane-slot"]')!
    const panel = document.querySelector<HTMLElement>('[data-slot="pane-panel"]')!
    expect(classTokens(slot)).toContain("lg:self-stretch")
    expect(classTokens(panel)).toContain("lg:h-full")
  })

  it("the source column and the claim workspace take the workspace's bottom padding and the viewport minimum height", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    for (const el of [sourceColumn(), claimWorkspace()]) {
      expect(classTokens(el)).toEqual(expect.arrayContaining(["lg:min-h-dvh", "pb-8"]))
    }
  })
})

// Review on PR #216: the argument route is bleed, so the loading and load-error states pad themselves on phone too, as the
// ready states do.
describe("issue 204 review: phone side padding in the loading and error states", () => {
  function renderWithArgument(getArgument: () => Response | Promise<Response>) {
    setViewport(390)
    window.location.hash = "#/arguments/7"
    stubApi({
      "GET /api/bookmarks": () => json(BOOKMARK_ROWS),
      "GET /api/session": () => json({ status: "ok" }),
      "GET /api/arguments/:id": getArgument,
    })
    render(
      <TooltipProvider>
        <App />
      </TooltipProvider>,
    )
  }
  const paddedAncestor = (el: Element) => el.closest<HTMLElement>('[class~="max-md:px-5"]')

  it("pads the loading state on phone", async () => {
    renderWithArgument(() => new Promise(() => {}))
    expect(paddedAncestor(await screen.findByText("Loading the argument…"))).not.toBeNull()
  })

  it("pads the load error, with its Try again, on phone", async () => {
    renderWithArgument(() => json({ error: "boom" }, 500))
    const message = await screen.findByText("Could not load this argument.")
    expect(paddedAncestor(message)).not.toBeNull()
    expect(within(paddedAncestor(message)!).getByRole("button", { name: "Try again" })).toBeTruthy()
  })
})

// Issue 171. With no claim selected, no claim row takes the selected treatment, statistic claims included.
describe("issue 171: no row is accented when no claim is selected", () => {
  it("renders the statistic claim with no active wash and no 3 px accent edge while nothing is selected", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    const rows = [...document.querySelectorAll<HTMLElement>('[data-slot="claim-row"]')]
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) {
      expect(classTokens(row)).not.toContain("bg-parchment-active-wash")
      expect(classTokens(row)).not.toContain("border-l-[3px]")
    }
  })
})
