import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { BOOKMARK_ROWS } from "@/test/api-fixtures"
import { json, stubApi } from "@/test/fake-api"

// Issue 117. Pen: Argument Workspace · Source and claims (HSSc8) and Reading · Source overlay · Desktop (UhWnC).
// At 1440 px with the 72 px sidebar the content is 1368 px wide.
//   Closed: source column 684 px, claims fill the rest.
//   Reading: source visible track 446 px (the 684 px column clipped), claims fill (446 px), reading pane 476 px.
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
  it("puts the back control, the source card and the SOURCE ARGUMENT label inside the source column", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    const column = sourceColumn()
    expect(column).not.toBeNull()
    const back = within(column!).getByRole("link", { name: /←\s+Arguments/ })
    expect(back.getAttribute("href")).toBe("#/arguments")
    expect(column!.querySelector('[data-slot="source-argument-card"]')).not.toBeNull()
    expect(within(column!).getByText("SOURCE ARGUMENT")).toBeTruthy()
    expect(back.closest('[data-slot="claim-workspace"]')).toBeNull()
  })
})

describe("issue 117: desktop closed state", () => {
  it("gives the source column 684 px and lets the claims fill the rest of the 1368 px content", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    expect(classTokens(sourceColumn())).toContain("md:w-[684px]")
    expect(classTokens(claimWorkspace())).toEqual(expect.arrayContaining(["flex-1", "min-w-0"]))
    // The source column sits in the track, and the track and the claim workspace share the row.
    expect(sourceColumn()!.parentElement).toBe(sourceTrack())
    expect(sourceTrack()!.parentElement).toBe(claimWorkspace()!.parentElement)
  })
})

describe("issue 117: desktop reading state", () => {
  it("clips the 684 px source column to a 446 px track, with the claims filling and a 476 px pane", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    await openFirstReading()
    expect(classTokens(sourceTrack())).toEqual(expect.arrayContaining(["md:w-[446px]", "md:overflow-hidden"]))
    expect(sourceTrack()!.contains(sourceColumn())).toBe(true)
    expect(classTokens(sourceColumn())).toContain("md:w-[684px]")
    expect(classTokens(claimWorkspace())).toContain("flex-1")
    expect(classTokens(readingPaneWrapper())).toContain("w-[476px]")
    expect(sourceTrack()!.contains(claimWorkspace())).toBe(false)
  })
})

describe("issue 117: the pane slides in and the claims keep their open state", () => {
  it("gives the pane a transform transition from translate-x-full that reduced motion turns off", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    await openFirstReading()
    expect(classTokens(readingPaneWrapper())).toEqual(
      expect.arrayContaining(["transition-transform", "starting:translate-x-full", "motion-reduce:transition-none"]),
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
    fireEvent.transitionEnd(screen.getByRole("complementary", { name: "Reading" }).parentElement as HTMLElement)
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

  it("keeps the 1240 px cap on the other routes", async () => {
    renderArgument(1440, "#/arguments")
    await screen.findByRole("heading", { name: "Arguments" })
    expect(classTokens(document.querySelector("main"))).toContain("max-w-[1240px]")
  })
})

describe("issue 117: phone stacks the source column above the claims", () => {
  it("puts the source column in one column above the claims, with no side-by-side split", async () => {
    renderArgument(390)
    await screen.findByRole("region", { name: "Claims" })
    const column = sourceColumn()
    expect(column).not.toBeNull()
    const row = claimWorkspace()!.parentElement as HTMLElement
    expect(classTokens(row)).toContain("max-md:flex-col")
    expect(sourceTrack()!.compareDocumentPosition(claimWorkspace()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(classTokens(sourceTrack())).not.toContain("md:w-[446px]")
  })

  it("opens reading as a full-screen dialog on phone, as in PMhbh", async () => {
    renderArgument(390)
    await screen.findByRole("region", { name: "Claims" })
    fireEvent.click((await screen.findAllByRole("button", { name: "Find reading →" }))[0])
    expect(await screen.findByRole("dialog", { name: "Reading" })).toBeTruthy()
  })
})

// Fix round 1 for issue 117. Narrow desktop widths: the row scrolls rather than clips, the closed source may shrink to
// make room for the claims (at least 360 px), and the source track animates its width between 684 and 446.
describe("issue 117 fix round 1: narrow desktop widths and the claims' move", () => {
  it("lets the row scroll on overflow, not clip, so the pane's close control stays reachable", async () => {
    renderArgument(1024)
    await screen.findByRole("region", { name: "Claims" })
    await openFirstReading()
    const row = claimWorkspace()!.parentElement as HTMLElement
    expect(classTokens(row)).toContain("md:overflow-x-auto")
    expect(classTokens(row)).not.toContain("md:overflow-x-clip")
  })

  it("lets the closed source column shrink, down to zero, so the claims keep room", async () => {
    renderArgument(1024)
    await screen.findByRole("region", { name: "Claims" })
    expect(classTokens(sourceTrack())).toEqual(expect.arrayContaining(["md:w-[684px]", "md:min-w-0", "md:shrink"]))
  })

  it("gives the claims a minimum width of 360 px on desktop", async () => {
    renderArgument(1024)
    await screen.findByRole("region", { name: "Claims" })
    expect(classTokens(claimWorkspace())).toContain("md:min-w-[360px]")
  })

  it("animates the source track width, with the 684 px inner column unchanged, and turns the animation off for reduced motion", async () => {
    renderArgument(1440)
    await screen.findByRole("region", { name: "Claims" })
    expect(classTokens(sourceTrack())).toEqual(expect.arrayContaining(["transition-[width]", "motion-reduce:transition-none"]))
    expect(classTokens(sourceColumn())).toContain("md:w-[684px]")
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
    fireEvent.transitionEnd(screen.getByRole("complementary", { name: "Reading" }).parentElement as HTMLElement)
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
