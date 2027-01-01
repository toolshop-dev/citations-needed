import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen, fireEvent } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { BOOKMARK_ROWS } from "@/test/api-fixtures"
import { json, stubApi } from "@/test/fake-api"
import { readFileSync } from "node:fs"
import { EMITTED_LAYOUT_CLASSES, SIDEBAR_WIDTH, WORKSPACE_BOTTOM, contentWidth, layoutClasses, pageLayouts } from "@/lib/page-layouts"

// Snapshot of the class strings the pages render, taken at HEAD before the layouts moved into one map. Each string is
// the element's full class attribute as the browser would see it. Viewport does not change these strings (the max-md
// and md variants are classes, not media-dependent markup), except where noted. readingPane is the exception: it is
// the pen value (476 px, #119), not the HEAD value.

const SNAPSHOT = {
  shell: "mx-auto flex box-content flex-col gap-6 max-md:px-5 md:px-0 pb-9",
  // Issue 200: on routes whose page pads itself, the shell has no side padding, so the masthead rule reaches the edges.
  shellBleed: "mx-auto flex box-content flex-col gap-6 md:px-0 pb-9",
  listColumn: "flex flex-col gap-0",
  // The Arguments home (pen AwZsr, k5udzz): a fixed 760 px track, centred in the content area on desktop.
  homeColumn: "flex flex-col gap-[38px] pt-5 max-md:pt-4 max-md:gap-[28px] md:mx-auto md:w-[760px] md:max-w-[calc(100%-80px)] max-md:px-5",
  formColumn: "flex flex-col gap-3 pt-6 max-md:pt-[28px] max-md:gap-[22px] md:mx-auto md:w-full md:max-w-[calc(100%-80px)]",
  bookmarksColumn: "flex flex-col gap-0",
  settingsColumn: "flex flex-col gap-0",
  // Issue 117 (pen: Argument Workspace HSSc8, Reading UhWnC). The argument route's shell is wide: no 1240 px cap.
  shellWide: "mx-auto flex box-content flex-col gap-6 max-md:px-5 md:px-0 pb-9",
  sourceColumn: "flex flex-col gap-[18px] pt-[22px] max-md:pt-5 lg:w-[50cqw] lg:min-h-dvh md:px-8 pb-8",
  sourceTrackClosed: "lg:w-[50cqw] lg:shrink-0 transition-[width] duration-300 motion-reduce:transition-none",
  sourceTrackOpen: "flex flex-col gap-0 lg:w-[33cqw] lg:shrink-0 lg:overflow-hidden transition-[width] duration-300 motion-reduce:transition-none",
  claimsInline: "flex min-w-0 lg:min-w-[360px] flex-1 flex-col gap-[15px] px-[28px] pt-[28px] pb-8 lg:min-h-dvh bg-parchment-paper border-l border-parchment-rule",
  claimsInlineOpen: "flex min-w-0 lg:min-w-[360px] flex-1 flex-col gap-[15px] px-[28px] pt-[28px] pb-8 lg:min-h-dvh bg-parchment-paper border-l border-parchment-rule lg:shadow-[-6px_0_16px_#33251720]",
  claimsDialog: "flex min-w-0 flex-1 flex-col gap-4",
  readingPane: "lg:w-[35cqw] lg:max-w-[476px] lg:h-full shrink-0 border-l border-parchment-rule",
  readingPanePanelOpen: "lg:w-[35cqw] lg:max-w-[476px] lg:h-full shrink-0 border-l border-parchment-rule transition-transform duration-300 motion-reduce:transition-none translate-x-0",
} as const

const SETTINGS = {
  stages: {
    structure: { model: "anthropic:claude-haiku-5-5", effort: "low" },
    plan: { model: "anthropic:claude-haiku-5-5", effort: "low" },
    select: { model: "anthropic:claude-haiku-5-5", effort: "medium" },
  },
  models: ["anthropic:claude-haiku-5-5", "anthropic:claude-sonnet-5-5"],
}

const WORK = {
  id: 7,
  title: "Caffeine and attention",
  doi: "10.1000/W1",
  openalexId: "W1",
  arguments: [],
  claims: [],
  bookmarks: [],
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
    "GET /api/session": () => json({ status: "ok" }),
    "GET /api/arguments": () => json([]),
    "GET /api/arguments/:id": () => json(ARGUMENT),
    "GET /api/settings": () => json(SETTINGS),
    "GET /api/works/:id": () => json(WORK),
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
// The home's masthead is its own full-width section above the home column, so the home column is found by its composer.
const homeColumn = () => document.querySelector('[data-slot="argument-composer"]')!.closest("section") as HTMLElement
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
    await screen.findByRole("heading", { name: "Make your case." })
    expect(classOf(document.querySelector("main"))).toBe(SNAPSHOT.shellBleed)
  })

  it("Arguments home: the fixed 760 px track", async () => {
    renderApp("#/arguments")
    await screen.findByRole("heading", { name: "Make your case." })
    expect(classOf(homeColumn())).toBe(SNAPSHOT.homeColumn)
  })

  it("Arguments list (#/arguments/all): full-bleed", async () => {
    renderApp("#/arguments/all")
    await screen.findByRole("heading", { name: "All arguments" })
    expect(classOf(pageRoot())).toBe(SNAPSHOT.listColumn)
  })

  it("New argument redirects to the home, which is the fixed home column", async () => {
    renderApp("#/arguments/new")
    await screen.findByRole("heading", { name: "Make your case." })
    expect(window.location.hash).toBe("#/arguments")
    expect(classOf(homeColumn())).toBe(SNAPSHOT.homeColumn)
  })

  it("Bookmarks", async () => {
    renderApp("#/bookmarks")
    await screen.findByRole("heading", { name: "Bookmarks" })
    expect(classOf(pageRoot())).toBe(SNAPSHOT.bookmarksColumn)
  })

  it("Settings", async () => {
    renderApp("#/settings")
    await screen.findByRole("heading", { name: "Model settings" })
    expect(classOf(pageRoot())).toBe(SNAPSHOT.settingsColumn)
  })

  it("Argument with the pane closed: source column and claim workspace", async () => {
    renderApp("#/arguments/7")
    await screen.findByRole("region", { name: "Claims" })
    expect(classOf(document.querySelector('[data-slot="source-column"]'))).toBe(`${SNAPSHOT.sourceColumn} bg-parchment-sheet`)
    expect(classOf(document.querySelector('[data-slot="source-track"]'))).toBe(SNAPSHOT.sourceTrackClosed)
    expect(classOf(claimWorkspace())).toBe(SNAPSHOT.claimsInline)
  })

  it("Argument with the pane open (desktop): source track, claim workspace and pane", async () => {
    renderApp("#/arguments/7", 1280)
    fireEvent.click(await screen.findByRole("button", { name: "Find reading →" }))
    await screen.findByRole("complementary", { name: "Reading" })
    expect(classOf(document.querySelector('[data-slot="source-column"]'))).toBe(`${SNAPSHOT.sourceColumn} bg-parchment-sheet`)
    expect(classOf(document.querySelector('[data-slot="source-track"]'))).toBe(SNAPSHOT.sourceTrackOpen)
    expect(classOf(claimWorkspace())).toBe(SNAPSHOT.claimsInlineOpen)
    expect(classOf(screen.getByRole("complementary", { name: "Reading" }).parentElement)).toBe(SNAPSHOT.readingPanePanelOpen)
  })

  it("Argument with the pane open (phone): claim workspace in the dialog presentation", async () => {
    renderApp("#/arguments/7", 390)
    fireEvent.click(await screen.findByRole("button", { name: "Find reading →" }))
    await screen.findByText("Planning searches…")
    expect(classOf(claimWorkspace())).toBe(SNAPSHOT.claimsDialog)
  })
})

// The pen values from results-w18.md (desktop widths and phone values) and fix5-adhoc-3.md (desktop side padding).
describe("page layouts: the numbers match the pen", () => {
  it("top and gap: Arguments home 20/38 desktop and 16/28 phone (pen AwZsr, k5udzz); New Argument phone 28/22", () => {
    expect([pageLayouts.homeColumn.top.desktop, pageLayouts.homeColumn.gap.desktop]).toEqual([20, 38])
    expect([pageLayouts.homeColumn.top.phone, pageLayouts.homeColumn.gap.phone]).toEqual([16, 28])
    expect([pageLayouts.formColumn.top.phone, pageLayouts.formColumn.gap.phone]).toEqual([28, 22])
  })

  // The bookmarks masthead (12 px top) and the list's content padding (16 px top) are the page's own, not the column's.
  // Its 40 px desktop sides are the masthead's (md:px-10) and the list's (pl-10 at xl), checked by the inset test in
  // desktop-columns-pen.test.tsx. The column itself adds none.
  it("bookmarks column: full-bleed, no fixed width, no side cap, no top padding and no gap", () => {
    expect(pageLayouts.bookmarksColumn.width).toBeNull()
    expect(pageLayouts.bookmarksColumn.top).toBeNull()
    expect(pageLayouts.bookmarksColumn.sideCap).toBeNull()
    expect(pageLayouts.bookmarksColumn.gap).toEqual({ phone: 0, desktop: 0 })
  })

  // Issue 117: the argument page's phone top 20 is the source column's (it stacks above the claims). The claims in the
  // reading dialog keep the split's phone gap 16.
  it("phone top and gap: source column top 20 (PMhbh), dialog claims gap 16", () => {
    expect(pageLayouts.sourceColumn.top).toEqual({ phone: 20, desktop: 22 })
    expect(pageLayouts.splitWorkspace.gap.phone).toBe(16)
  })

  it("shell: 20 px at the sides and 36 px at the bottom on phone, no side padding on desktop", () => {
    expect(pageLayouts.pageShell.side).toEqual({ phone: 20, desktop: 0 })
    expect(pageLayouts.pageShell.bottom).toBe(36)
    expect(pageLayouts.pageShell.maxWidth).toBeNull()
  })

  it("the shell has no max width: it takes the content column beside the sidebar", () => {
    expect(pageLayouts.pageShell.maxWidth).toBeNull()
  })

  it("no column has a fixed desktop width: the form column has 40 px sides, and the list and settings are full-bleed", () => {
    for (const name of ["listColumn", "formColumn", "settingsColumn"] as const) expect(pageLayouts[name].width).toBeNull()
    expect(pageLayouts.formColumn.sideCap).toBe(40)
    for (const name of ["listColumn", "settingsColumn"] as const) {
      expect([pageLayouts[name].sideCap, pageLayouts[name].top]).toEqual([null, null])
    }
  })
  it("the reading pane is 35% of the row capped at 476 px, the source column half the row, and the visible track a third", () => {
    expect(pageLayouts.splitWorkspace.paneShare).toBe(35)
    expect(pageLayouts.splitWorkspace.paneMax).toBe(476)
    expect(pageLayouts.sourceColumn.kind).toBe("column")
    expect(pageLayouts.sourceColumn.share).toBe(50)
    // The source column's padding and gap (HSSc8): top 22, gap 18, 32 on each side and at the bottom.
    expect(pageLayouts.sourceColumn.top).toEqual({ phone: 20, desktop: 22 })
    expect(pageLayouts.sourceColumn.gap).toEqual({ phone: 18, desktop: 18 })
    expect(pageLayouts.sourceColumn.inset).toBe(32)
    expect(pageLayouts.sourceColumn.bottom).toBe(32)
    expect(pageLayouts.sourceVisibleTrack.kind).toBe("column")
    expect(pageLayouts.sourceVisibleTrack.share).toBe(33)
  })

  it("penFrames name the current pen frame UhWnC, not A4jsw5", () => {
    const split = pageLayouts.splitWorkspace.penFrames.join(" | ")
    expect(split).toContain("Reading · Source overlay · Desktop (UhWnC)")
    expect(split).not.toContain("A4jsw5")
    const column = pageLayouts.sourceColumn.penFrames.join(" | ")
    expect(column).toContain("Argument Workspace · Source and claims (HSSc8)")
    expect(column).toContain("Reading · Source overlay · Desktop (UhWnC)")
    const track = pageLayouts.sourceVisibleTrack.penFrames.join(" | ")
    expect(track).toContain("Reading · Source overlay · Desktop (UhWnC)")
    expect(track).toContain("p3OXVY")
  })

  it("the argument workspace's layouts name the pen frames HSSc8 and UhWnC, and no penFrames names a frame that is gone", () => {
    expect(pageLayouts.splitWorkspace.penFrames.join(" | ")).toContain("HSSc8")
    const everyFrame = Object.values(pageLayouts).flatMap((layout) => [...layout.penFrames]).join(" | ")
    for (const gone of ["A4jsw5", "mF11N", "D8kM7", "KDXMp"]) expect(everyFrame).not.toContain(gone)
  })
})

// The helper returns exactly the class strings the pages rendered at HEAD (SNAPSHOT above).
describe("layoutClasses returns the snapshot strings", () => {
  it.each([
    ["pageShell", SNAPSHOT.shell],
    ["listColumn", SNAPSHOT.listColumn],
    ["homeColumn", SNAPSHOT.homeColumn],
    ["formColumn", SNAPSHOT.formColumn],
    ["bookmarksColumn", SNAPSHOT.bookmarksColumn],
    ["settingsColumn", SNAPSHOT.settingsColumn],
    ["sourceColumn", SNAPSHOT.sourceColumn],
    ["sourceVisibleTrack", "flex flex-col gap-0 lg:w-[33cqw]"],
  ] as const)("%s", (name, expected) => {
    expect(layoutClasses(name)).toBe(expected)
  })

  it("pageShell with the wide option drops the 1240 px cap and nothing else", () => {
    expect(layoutClasses("pageShell", { wide: true })).toBe(SNAPSHOT.shellWide)
    expect(layoutClasses("pageShell", { wide: false })).toBe(SNAPSHOT.shell)
  })

  it("splitWorkspace: claim workspace inline and in the dialog, and the pane", () => {
    expect(layoutClasses("splitWorkspace", { presentation: "inline" })).toBe(SNAPSHOT.claimsInline)
    expect(layoutClasses("splitWorkspace", { presentation: "dialog" })).toBe(SNAPSHOT.claimsDialog)
    expect(layoutClasses("splitWorkspace", { part: "pane" })).toBe(SNAPSHOT.readingPane)
  })
})

// Every class token the layouts can emit, across every layout and every split option.
function emittedTokens(): Set<string> {
  const out = new Set<string>()
  const add = (classes: string) => classes.split(" ").forEach((token) => out.add(token))
  for (const name of Object.keys(pageLayouts) as Array<keyof typeof pageLayouts>) {
    if (pageLayouts[name].kind === "split") {
      for (const presentation of ["inline", "dialog"] as const) add(layoutClasses(name, { presentation }))
      for (const open of [true, false]) add(layoutClasses(name, { presentation: "inline", open }))
      add(layoutClasses(name, { part: "pane" }))
      for (const open of [true, false]) add(layoutClasses(name, { part: "slot", open }))
    } else {
      add(layoutClasses(name))
      add(layoutClasses(name, { part: "track" }))
    }
  }
  add(layoutClasses("pageShell", { wide: true }))
  add(layoutClasses("pageShell", { wide: true, flush: true }))
  add(layoutClasses("pageShell", { bleed: true }))
  return out
}

// Tailwind v4 generates a utility only when its class name appears as literal text in a source file. The helper builds
// its strings at runtime, so each token it can emit must be listed as a literal in page-layouts.ts.
describe("every class a layout emits is a literal Tailwind can see", () => {
  it("EMITTED_LAYOUT_CLASSES lists every token that layoutClasses emits", () => {
    const listed = new Set<string>(EMITTED_LAYOUT_CLASSES)
    expect([...emittedTokens()].filter((token) => !listed.has(token)).sort()).toEqual([])
  })

  it("EMITTED_LAYOUT_CLASSES lists no token that no layout emits", () => {
    const emitted = emittedTokens()
    expect(EMITTED_LAYOUT_CLASSES.filter((token) => !emitted.has(token))).toEqual([])
  })

  it("writes each listed token as a quoted literal in page-layouts.ts, not built from a template", () => {
    const source = readFileSync(`${process.cwd()}/src/lib/page-layouts.ts`, "utf8")
    expect(EMITTED_LAYOUT_CLASSES.filter((token) => !source.includes(`"${token}"`))).toEqual([])
  })
})

// The work page is full-width text, with no pen frame. It takes the same desktop side inset as the fixed columns
// (40 px each side), so its text does not run to the shell's edge.
describe("the work page has the desktop side inset", () => {
  const INSET = ["md:mx-auto", "md:max-w-[calc(100%-80px)]"]

  it("the textPage layout is 40 px on each side on desktop", () => {
    expect(pageLayouts.textPage.sideCap).toBe(40)
  })

  it("the work article", async () => {
    renderApp("#/works/7")
    const article = (await screen.findByRole("heading", { name: "Caffeine and attention" })).closest("article")
    expect(article).toBe(pageRoot())
    for (const token of INSET) expect(article!.classList).toContain(token)
  })
})

// The not-found page has a pen frame (BNQbn): its stack is centred, and on desktop it fills the viewport and centres down it.
describe("the not-found page is centred, as pen frame BNQbn is", () => {
  it("the notFound layout centres its stack and fills the viewport on desktop", () => {
    expect(pageLayouts.notFound.center).toBe(true)
    expect(pageLayouts.notFound.fill).toBe(true)
    expect(pageLayouts.notFound.penFrames.join(" | ")).toContain("BNQbn")
  })

  it("the not-found page is the notFound layout, in a shell that drops its bottom padding at md and up", async () => {
    renderApp("#/nope")
    const heading = await screen.findByRole("heading", { name: "Page not found" })
    const section = heading.closest("section")
    expect(section).toBe(pageRoot())
    expect(classOf(section)).toBe(layoutClasses("notFound"))
    expect(classOf(document.querySelector("main"))).toBe(layoutClasses("pageShell", { flush: true }))
  })
})

// Round 4 fixes for issue 117: the reading row's widths come from the map, not from the component.
describe("the reading row's widths come from pageLayouts", () => {
  it("the closed source track is the source column's width", () => {
    expect(layoutClasses("sourceColumn", { part: "track" })).toBe(`lg:w-[${pageLayouts.sourceColumn.share}cqw] lg:shrink-0`)
  })

  it("the pane slot is the pane width when open and 0 when closed", () => {
    expect(layoutClasses("splitWorkspace", { part: "slot", open: true })).toContain(`lg:w-[${pageLayouts.splitWorkspace.paneShare}cqw]`)
    expect(layoutClasses("splitWorkspace", { part: "slot", open: false })).toContain("lg:w-0")
  })
})

// Issue 126. The argument workspace fills the viewport below the header when its content is shorter (lg:min-h-dvh on the
// split and on the source column), its bottom padding comes from one constant, and the argument route's shell adds none.
describe("issue 126: the argument workspace fills the viewport and takes its bottom spacing from one place", () => {
  it("the claim workspace (split, inline) and the source column have a viewport minimum height on desktop", () => {
    expect(layoutClasses("splitWorkspace", { presentation: "inline" })).toContain("lg:min-h-dvh")
    expect(layoutClasses("sourceColumn")).toContain("lg:min-h-dvh")
  })

  it("the dialog claims on phone have no viewport minimum height", () => {
    expect(layoutClasses("splitWorkspace", { presentation: "dialog" })).not.toContain("min-h-dvh")
  })

  it("the source column and the split share one bottom constant, 32 px", () => {
    expect(WORKSPACE_BOTTOM).toBe(32)
    expect(pageLayouts.splitWorkspace.bottom).toBe(WORKSPACE_BOTTOM)
    expect(pageLayouts.sourceColumn.bottom).toBe(WORKSPACE_BOTTOM)
  })

  it("the argument route's shell keeps pb-9 on phone and clears it at md and up; other shells keep pb-9 with no override", () => {
    const flush = layoutClasses("pageShell", { wide: true, flush: true }).split(" ")
    expect(flush).toEqual(expect.arrayContaining(["pb-9", "md:pb-0"]))
    const plain = layoutClasses("pageShell").split(" ")
    expect(plain).toContain("pb-9")
    expect(plain).not.toContain("md:pb-0")
  })
})

// The content width is computed from the sidebar state, at the pen's 1440 frame. Expanded is 248 px and collapsed 72 px.
describe("content width follows the sidebar state", () => {
  const frame = 1440

  it("the sidebar is 248 px expanded and 72 px collapsed, as the pen's Desktop Sidebar frames", () => {
    expect(SIDEBAR_WIDTH).toEqual({ expanded: 248, collapsed: 72 })
  })

  it("the list column at 1440: 1192 px expanded, 1368 px collapsed (full-bleed)", () => {
    expect(contentWidth("listColumn", { frame, sidebar: "expanded" })).toBe(1192)
    expect(contentWidth("listColumn", { frame, sidebar: "collapsed" })).toBe(1368)
  })

  it("the split workspace at 1440 collapsed (XFpTQ, WAyDY): 1368 px", () => {
    expect(contentWidth("splitWorkspace", { frame, sidebar: "collapsed" })).toBe(1368)
  })

  it("the split with the pane open is a third (track), the rest (claims) and 35% (pane): the shares add up to the row", () => {
    expect(pageLayouts.sourceVisibleTrack.share! + pageLayouts.splitWorkspace.paneShare!).toBe(68)
    expect(contentWidth("sourceVisibleTrack", { frame, sidebar: "collapsed" })).toBe(Math.round(1368 * 0.33))
    expect(contentWidth("splitWorkspace", { frame, sidebar: "collapsed" })).toBe(1368)
  })

  it("the shell takes the content column: 1192 px expanded, 1368 px collapsed", () => {
    expect(contentWidth("pageShell", { frame, sidebar: "expanded" })).toBe(1192)
    expect(contentWidth("pageShell", { frame, sidebar: "collapsed" })).toBe(1368)
  })
})

// The sidebar is a flex sibling of the content column, so the column's width follows the sidebar's real width. The
// list page's class string does not change when the sidebar collapses: the column fills what is left.
describe("the rendered app in both sidebar states", () => {
  const sidebarOf = (button: HTMLElement) => button.closest("aside") as HTMLElement
  const classTokensOf = (el: Element) => classOf(el).split(/\s+/).filter(Boolean)

  it("expanded by default: the aside is 248 px, and the list page takes the content column", async () => {
    renderApp("#/arguments/all", 1440)
    await screen.findByRole("heading", { name: "All arguments" })
    const aside = sidebarOf(screen.getByRole("button", { name: "Collapse sidebar" }))
    expect(classOf(aside)).toContain("w-[248px]")
    expect(classOf(pageRoot())).toBe(layoutClasses("listColumn"))
    expect(classTokensOf(pageRoot()).some((token) => token.startsWith("md:w-["))).toBe(false)
  })

  it("after Collapse sidebar: the aside is 72 px, and the list page's class string is the same", async () => {
    renderApp("#/arguments", 1440)
    await screen.findByRole("heading", { name: "Make your case." })
    const before = classOf(pageRoot())
    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }))
    const aside = sidebarOf(await screen.findByRole("button", { name: "Expand sidebar" }))
    expect(classOf(aside)).toContain("w-[72px]")
    expect(classOf(aside)).not.toContain("w-[248px]")
    expect(classOf(pageRoot())).toBe(before)
  })
})
