import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { BOOKMARK_ROWS } from "@/test/api-fixtures"
import { shortDateTime } from "@/lib/format"
import { deferred, json, stubApi, type Routes } from "@/test/fake-api"
import { clearSelection, selectText } from "@/test/selection"

// The source lines are debug aids, shown only with VITE_DEBUG_SOURCES=true (lib/debug.ts).
const debug = vi.hoisted(() => ({ on: false }))
vi.mock("@/lib/debug", () => ({
  get SHOW_DEBUG_SOURCES() {
    return debug.on
  },
}))

afterEach(() => {
  debug.on = false
  cleanup()
  vi.unstubAllGlobals()
  window.location.hash = ""
})

// Flat pipeline shape: four claims in one list. A (flagged), B (flagged), C (holds as stated), D (flagged, reading saved).
const CLAIMS = [
  { id: "1", text: "Coffee improves focus.", evidence: "source", note: "needs a trial", recency: "recent", hasReading: false },
  { id: "2", text: "Caffeine blocks adenosine.", evidence: "statistic", note: "", recency: "either", hasReading: false },
  { id: "3", text: "Coffee is a drink.", evidence: "none", note: "", recency: "foundational", hasReading: false },
  { id: "4", text: "Dose matters.", evidence: "logic_gap", note: "", recency: "either", hasReading: true },
]

const ARGUMENT = { id: 7, title: "Coffee improves focus", text: "Coffee improves focus.\nCaffeine blocks adenosine.", claims: CLAIMS }

const READING = {
  runId: 41,
  queries: ["caffeine attention"],
  candidates: [{ id: "k1", type: "article", title: "Caffeine and attention", authors: "A. Rivera", year: "2024", venue: "", citations: null, abstract: "", url: "https://example.org/W1", doi: "", accessLabel: "open access", openalexId: "W1" }],
  selected: [{ item: { id: "k1", type: "article", title: "Caffeine and attention", authors: "A. Rivera", year: "2024", venue: "", citations: null, abstract: "", url: "https://example.org/W1", doi: "", accessLabel: "open access", openalexId: "W1" }, why: "reports the effect", alsoSurfacedFor: [] }],
  fallbackSearches: [],
}

// A structure reply as the server sends it: the claims and where the reply came from.
const STAGE_FRESH = { cached: false, calledAt: "2026-12-09T09:30:00.000Z" }
const structured = (stage = STAGE_FRESH) => ({ claims: CLAIMS.map(({ hasReading: _h, ...c }) => c), stage })

function renderApp(hash: string, routes: Routes) {
  window.location.hash = hash
  const fetchMock = stubApi({ "GET /api/session": () => json({ status: "ok" }), "GET /api/bookmarks": () => json(BOOKMARK_ROWS), ...routes })
  render(
    <TooltipProvider>
      <App />
    </TooltipProvider>,
  )
  return fetchMock
}

const claimsRegion = () => screen.findByRole("region", { name: "Claims" })

describe("criterion 11: argument view while structuring and once ready", () => {
  it("shows Structuring… in the claims area while the request runs, then the tree and the claim count", async () => {
    const structure = deferred<Response>()
    renderApp("#/arguments/7?structure=1", {
      "GET /api/arguments/:id": () => json({ ...ARGUMENT, claims: [] }),
      "POST /api/arguments/:id/structure": () => structure.promise,
    })
    expect(await within(await claimsRegion()).findByText("Structuring…")).toBeTruthy()
    structure.resolve(json(structured(), 200))
    expect(await within(await claimsRegion()).findByText("Coffee improves focus.")).toBeTruthy()
    expect(screen.getByText("4 claims · 3 need evidence")).toBeTruthy()
  })

  it("shows the structure error with Try again on a reload with no claims and no run in progress", async () => {
    renderApp("#/arguments/7", { "GET /api/arguments/:id": () => json({ ...ARGUMENT, claims: [] }) })
    const region = await claimsRegion()
    expect(await within(region).findByText("Could not structure this argument. Your text is still here.")).toBeTruthy()
    expect(within(region).getByRole("button", { name: "Try again" })).toBeTruthy()
    expect(screen.queryByText("No claims were found. Try adding more detail to the argument.")).toBeNull()
    expect(screen.getByText("Coffee improves focus.", { exact: false })).toBeTruthy()
  })

  it("Try again on that state posts to the structure route", async () => {
    const fetchMock = renderApp("#/arguments/7", {
      "GET /api/arguments/:id": () => json({ ...ARGUMENT, claims: [] }),
      "POST /api/arguments/:id/structure": () => json(structured()),
    })
    fireEvent.click(within(await claimsRegion()).getByRole("button", { name: "Try again" }))
    // B2: the retry on the structure-error view bypasses the cache, so it makes a fresh model call.
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url, init]) => String(url) === "/api/arguments/7/structure?bypassCache=true" && (init as RequestInit)?.method === "POST")).toBe(true),
    )
    expect(await within(await claimsRegion()).findByText("Coffee improves focus.")).toBeTruthy()
  })

  it("shows the no-claims line when the structure call itself returns zero claims", async () => {
    renderApp("#/arguments/7?structure=1", {
      "GET /api/arguments/:id": () => json({ ...ARGUMENT, claims: [] }),
      "POST /api/arguments/:id/structure": () => json({ claims: [], stage: STAGE_FRESH }),
    })
    expect(await within(await claimsRegion()).findByText("No claims were found. Try adding more detail to the argument.")).toBeTruthy()
    expect(screen.getByText("Coffee improves focus.", { exact: false })).toBeTruthy()
  })

  it("shows a plain error with Try again when structuring fails", async () => {
    let attempts = 0
    renderApp("#/arguments/7?structure=1", {
      "GET /api/arguments/:id": () => json({ ...ARGUMENT, claims: [] }),
      "POST /api/arguments/:id/structure": () => {
        attempts += 1
        return json({ error: "the structure stage failed" }, 502)
      },
    })
    expect(await within(await claimsRegion()).findByText("Could not structure this argument. Your text is still here.")).toBeTruthy()
    fireEvent.click(within(await claimsRegion()).getByRole("button", { name: "Try again" }))
    await waitFor(() => expect(attempts).toBe(2))
  })
})

describe("B2: the structure stage's source on the argument view", () => {
  beforeEach(() => {
    debug.on = true
  })

  it("hides the source line by default", async () => {
    debug.on = false
    renderApp("#/arguments/7", {
      "GET /api/arguments/:id": () => json({ ...ARGUMENT, structureSource: STAGE_FRESH }),
    })
    expect(await within(await claimsRegion()).findByText("Coffee improves focus.", { exact: false })).toBeTruthy()
    expect(screen.queryByText(/From cache, saved|Fresh call at/)).toBeNull()
  })

  it("shows From cache, saved <time> when the structure reply came from the cache", async () => {
    const savedAt = "2026-12-08T10:00:00.000Z"
    renderApp("#/arguments/7?structure=1", {
      "GET /api/arguments/:id": () => json({ ...ARGUMENT, claims: [] }),
      "POST /api/arguments/:id/structure": () => json(structured({ cached: true, calledAt: savedAt })),
    })
    expect(await within(await claimsRegion()).findByText(`From cache, saved ${shortDateTime(savedAt)}`)).toBeTruthy()
  })

  it("shows Fresh call at <time> when the structure reply is a fresh model call", async () => {
    renderApp("#/arguments/7?structure=1", {
      "GET /api/arguments/:id": () => json({ ...ARGUMENT, claims: [] }),
      "POST /api/arguments/:id/structure": () => json(structured(STAGE_FRESH)),
    })
    expect(await within(await claimsRegion()).findByText(`Fresh call at ${shortDateTime(STAGE_FRESH.calledAt)}`)).toBeTruthy()
  })
})

describe("criterion 12: claim tree", () => {
  it("shows Find reading only on flagged claims, and no saved marker on the claim row", async () => {
    renderApp("#/arguments/7", { "GET /api/arguments/:id": () => json(ARGUMENT) })
    await within(await claimsRegion()).findByText("Coffee improves focus.")
    const findButtons = screen.getAllByRole("button", { name: "Find reading →" })
    expect(findButtons.length).toBe(3)
    const holds = screen.getByText("Coffee is a drink.").closest("[data-slot='claim-row']")!
    expect(within(holds as HTMLElement).queryByRole("button", { name: "Find reading →" })).toBeNull()
    const saved = screen.getByText("Dose matters.").closest("[data-slot='claim-row']") as HTMLElement
    expect(within(saved).getByRole("button", { name: "Find reading →" })).toBeTruthy()
    expect(within(saved).queryByText("Reading saved")).toBeNull()
  })

  it("shows every claim at one level, with no sub-claim control", async () => {
    renderApp("#/arguments/7", { "GET /api/arguments/:id": () => json(ARGUMENT) })
    await within(await claimsRegion()).findByText("Coffee improves focus.")
    expect(screen.getByText("Caffeine blocks adenosine.")).toBeTruthy()
    expect(screen.queryByRole("button", { name: /sub-claim/ })).toBeNull()
    const rows = document.querySelectorAll("[data-slot='claim-row']")
    expect(rows).toHaveLength(CLAIMS.length)
    for (const row of rows) expect(row.parentElement?.closest("[data-slot='claim-row']")).toBeNull()
  })

  it("keeps a claim's reading pane open and closed without hiding any other claim", async () => {
    renderApp("#/arguments/7", {
      "GET /api/arguments/:id": () => json(ARGUMENT),
      "POST /api/claims/:id/reading": () => json(READING),
    })
    await within(await claimsRegion()).findByText("Coffee improves focus.")
    const first = screen.getByText("Coffee improves focus.").closest("[data-slot='claim-row']") as HTMLElement
    fireEvent.click(within(first).getByRole("button", { name: "Find reading →" }))
    expect(await screen.findByRole("complementary", { name: "Reading" })).toBeTruthy()
    fireEvent.keyDown(document, { key: "Escape" })
    await waitFor(() => expect(screen.queryByRole("complementary", { name: "Reading" })).toBeNull())
    expect(screen.getByText("Caffeine blocks adenosine.")).toBeTruthy()
  })
})

describe("AC14: a claim named in the link", () => {
  it("scrolls that claim's row into view, and starts no search", async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    try {
      const fetchMock = renderApp("#/arguments/7?claim=2", { "GET /api/arguments/:id": () => json(ARGUMENT) })
      await claimsRegion()
      await waitFor(() => expect(scroll).toHaveBeenCalled())
      const row = scroll.mock.contexts[0] as HTMLElement
      expect(row.dataset.claimId).toBe("2")
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/reading"))).toBe(false)
      expect(screen.queryByRole("complementary", { name: "Reading" })).toBeNull()
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
    }
  })
})

// The page's own fake server for passages: it keeps the links made, and the span list GET returns follows them.
function passageServer() {
  const links: Array<{ id: number; text: string }> = []
  const routes: Routes = {
    "GET /api/arguments/:id": () =>
      json({
        ...ARGUMENT,
        claims: CLAIMS,
        spans: links.length === 0 ? [] : [{ id: 5, start: 0, end: 6, quote: "Coffee", status: "found", claims: [...links], bookmarks: [] }],
      }),
    "POST /api/arguments/:id/spans": () => json({ id: 5 }, 201),
    "POST /api/spans/:id/links": ({ body }) => {
      const claimId = (body as { claimId: number }).claimId
      const claim = CLAIMS.find((c) => Number(c.id) === claimId)!
      links.push({ id: claimId, text: claim.text })
      return new Response(null, { status: 204 })
    },
  }
  return routes
}

function selectPassage() {
  const paragraph = document.querySelector<HTMLElement>('[data-slot="source-argument-card"] p')!
  // The first text node of the paragraph: a highlighted passage wraps its text in a mark, so firstChild is not always text.
  const first = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT).nextNode()!
  selectText(first, 0, 6)
  fireEvent.mouseUp(paragraph)
}

describe("criterion B3: a selected passage is linked to a claim", () => {
  afterEach(() => clearSelection())

  it("creates the span from the range, links it to the chosen claim, and shows the highlight", async () => {
    const fetchMock = renderApp("#/arguments/7", passageServer())
    await claimsRegion()
    selectPassage()
    fireEvent.change(await screen.findByRole("combobox", { name: "Claim to link" }), { target: { value: "1" } })
    fireEvent.click(screen.getByRole("button", { name: "Link passage" }))

    await waitFor(() => expect(document.querySelector('mark[data-slot="span-highlight"]')?.textContent).toBe("Coffee"))
    const urls = fetchMock.mock.calls.map(([url, init]) => `${(init as RequestInit)?.method ?? "GET"} ${String(url)}`)
    const created = urls.indexOf("POST /api/arguments/7/spans")
    const linked = urls.indexOf("POST /api/spans/5/links")
    expect(created).toBeGreaterThanOrEqual(0)
    expect(linked).toBeGreaterThan(created)
    const spanBody = fetchMock.mock.calls[created][1] as RequestInit
    expect(JSON.parse(spanBody.body as string)).toEqual({ start: 0, end: 6 })
    const linkBody = fetchMock.mock.calls[linked][1] as RequestInit
    expect(JSON.parse(linkBody.body as string)).toEqual({ claimId: 1 })
  })
})

describe("criterion B4: a second claim on the same passage", () => {
  afterEach(() => clearSelection())

  it("lists both claims behind the highlight once the page has refreshed", async () => {
    renderApp("#/arguments/7", passageServer())
    await claimsRegion()
    selectPassage()
    fireEvent.change(await screen.findByRole("combobox", { name: "Claim to link" }), { target: { value: "1" } })
    fireEvent.click(screen.getByRole("button", { name: "Link passage" }))
    await waitFor(() => expect(document.querySelector('mark[data-slot="span-highlight"]')).not.toBeNull())

    selectPassage()
    fireEvent.change(await screen.findByRole("combobox", { name: "Claim to link" }), { target: { value: "3" } })
    fireEvent.click(screen.getByRole("button", { name: "Link passage" }))

    const list = await waitFor(() => {
      const found = screen.getByRole("list", { name: "Claims behind this passage" })
      expect(within(found).getAllByRole("listitem")).toHaveLength(2)
      return found
    })
    expect(within(list).getByText("Coffee improves focus.")).toBeTruthy()
    expect(within(list).getByText("Coffee is a drink.")).toBeTruthy()
  })
})

describe("the structure source on a loaded argument (saved with the claim tree)", () => {
  it("shows From cache, saved <time> for an argument loaded with claims and a saved structure source", async () => {
    debug.on = true
    const savedAt = "2026-12-08T10:00:00.000Z"
    renderApp("#/arguments/7", {
      "GET /api/arguments/:id": () => json({ ...ARGUMENT, structureSource: { cached: true, calledAt: savedAt } }),
    })
    expect(await within(await claimsRegion()).findByText(`From cache, saved ${shortDateTime(savedAt)}`)).toBeTruthy()
  })

  it("shows Fresh call at <time> for a loaded argument whose saved structure source is a fresh call", async () => {
    debug.on = true
    renderApp("#/arguments/7", {
      "GET /api/arguments/:id": () => json({ ...ARGUMENT, structureSource: STAGE_FRESH }),
    })
    expect(await within(await claimsRegion()).findByText(`Fresh call at ${shortDateTime(STAGE_FRESH.calledAt)}`)).toBeTruthy()
  })

  it("shows no source line for a loaded argument whose structureSource is null", async () => {
    renderApp("#/arguments/7", {
      "GET /api/arguments/:id": () => json({ ...ARGUMENT, structureSource: null }),
    })
    expect(await within(await claimsRegion()).findByText("Coffee improves focus.", { exact: false })).toBeTruthy()
    expect(screen.queryByText(/From cache, saved|Fresh call at/)).toBeNull()
  })
})

describe("#91: the argument page polls the reading progress while the pane is searching", () => {
  it("passes the stage the server reports to the reading pane, rather than a fixed step", async () => {
    renderApp("#/arguments/7", {
      "GET /api/arguments/:id": () => json(ARGUMENT),
      "POST /api/claims/:id/reading": () => new Promise(() => {}),
      "GET /api/claims/:id/reading/progress": () => json({ stage: "selection" }),
    })
    await claimsRegion()
    fireEvent.click(screen.getAllByRole("button", { name: "Find reading →" })[0])
    expect(await screen.findByText("Choosing the best matches…", {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.queryByText("Searching OpenAlex…")).toBeNull()
  })

  it("stops polling once the search has finished", async () => {
    const reading = deferred<typeof READING>()
    const fetchMock = renderApp("#/arguments/7", {
      "GET /api/arguments/:id": () => json(ARGUMENT),
      "POST /api/claims/:id/reading": () => reading.promise.then((body) => json(body)),
      "GET /api/claims/:id/reading/progress": () => json({ stage: "searching" }),
    })
    await claimsRegion()
    fireEvent.click(screen.getAllByRole("button", { name: "Find reading →" })[0])
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/reading/progress"))).toBe(true))
    reading.resolve(READING)
    await screen.findByText("Caffeine and attention")
    const polls = () => fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/reading/progress")).length
    const settled = polls()
    await new Promise((resolve) => setTimeout(resolve, 1200))
    expect(polls()).toBe(settled)
  })
})

describe("#91: a saved reading is loaded, not searched", () => {
  it("never shows Planning searches… while only the saved-reading GET is pending", async () => {
    const saved = deferred<typeof READING | null>()
    renderApp("#/arguments/7", {
      "GET /api/arguments/:id": () => json(ARGUMENT),
      "GET /api/claims/:id/reading": () => saved.promise.then((body) => json(body)),
    })
    await claimsRegion()
    const row = screen.getByText("Dose matters.").closest("[data-slot='claim-row']") as HTMLElement
    fireEvent.click(within(row).getByRole("button", { name: "Find reading →" }))
    await screen.findByRole("complementary", { name: "Reading" })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.queryByText("Planning searches…")).toBeNull()
    expect(screen.getByText("Loading the reading…")).toBeTruthy()
    saved.resolve(READING)
    await screen.findByText("Caffeine and attention")
  })
})

describe("#91 review round 2: replies and claim rows follow the current search", () => {
  it("a poll sent before Search again does not overwrite the new search's stage", async () => {
    const late = deferred<{ stage: string | null }>()
    let progressCalls = 0
    renderApp("#/arguments/7", {
      "GET /api/arguments/:id": () => json(ARGUMENT),
      "POST /api/claims/:id/reading": () => new Promise(() => {}),
      "GET /api/claims/:id/reading/progress": () => {
        progressCalls += 1
        return progressCalls === 1 ? late.promise.then((body) => json(body)) : json({ stage: null })
      },
    })
    await claimsRegion()
    fireEvent.click(screen.getAllByRole("button", { name: "Find reading →" })[0])
    await waitFor(() => expect(progressCalls).toBe(1))
    fireEvent.click(screen.getByRole("button", { name: "Search again" }))
    expect(screen.getByText("Planning searches…")).toBeTruthy()
    late.resolve({ stage: "selection" })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.queryByText("Choosing the best matches…")).toBeNull()
    expect(screen.getByText("Planning searches…")).toBeTruthy()
  })

  it("a saved-reading load does not mark the claim row as Reading in progress", async () => {
    const saved = deferred<typeof READING | null>()
    renderApp("#/arguments/7", {
      "GET /api/arguments/:id": () => json(ARGUMENT),
      "GET /api/claims/:id/reading": () => saved.promise.then((body) => json(body)),
    })
    await claimsRegion()
    const row = screen.getByText("Dose matters.").closest("[data-slot='claim-row']") as HTMLElement
    fireEvent.click(within(row).getByRole("button", { name: "Find reading →" }))
    await screen.findByText("Loading the reading…")
    expect(screen.queryByText("Reading in progress…")).toBeNull()
    saved.resolve(READING)
    await screen.findByText("Caffeine and attention")
  })
})

