import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { BOOKMARK_ROWS } from "@/test/api-fixtures"
import { deferred, json, stubApi, type Routes } from "@/test/fake-api"

afterEach(() => {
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

function renderApp(hash: string, routes: Routes) {
  window.location.hash = hash
  const fetchMock = stubApi({ "GET /api/bookmarks": () => json(BOOKMARK_ROWS), ...routes })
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
    structure.resolve(json(CLAIMS.map(({ hasReading: _h, ...c }) => c), 200))
    expect(await within(await claimsRegion()).findByText("Coffee improves focus.")).toBeTruthy()
    expect(screen.getByText("4 claims. Open a claim to see its detail, then Find reading on a flagged one.")).toBeTruthy()
  })

  it("shows the structure error with Try again on a reload with no claims and no run in progress", async () => {
    renderApp("#/arguments/7", { "GET /api/arguments/:id": () => json({ ...ARGUMENT, claims: [] }) })
    const region = await claimsRegion()
    expect(await within(region).findByText("Could not structure the argument.")).toBeTruthy()
    expect(within(region).getByRole("button", { name: "Try again" })).toBeTruthy()
    expect(screen.queryByText("No claims were found. Try adding more detail to the argument.")).toBeNull()
    expect(screen.getByText("Coffee improves focus.", { exact: false })).toBeTruthy()
  })

  it("Try again on that state posts to the structure route", async () => {
    const fetchMock = renderApp("#/arguments/7", {
      "GET /api/arguments/:id": () => json({ ...ARGUMENT, claims: [] }),
      "POST /api/arguments/:id/structure": () => json(CLAIMS.map(({ hasReading: _h, ...c }) => c)),
    })
    fireEvent.click(within(await claimsRegion()).getByRole("button", { name: "Try again" }))
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url, init]) => String(url) === "/api/arguments/7/structure" && (init as RequestInit)?.method === "POST")).toBe(true),
    )
    expect(await within(await claimsRegion()).findByText("Coffee improves focus.")).toBeTruthy()
  })

  it("shows the no-claims line when the structure call itself returns zero claims", async () => {
    renderApp("#/arguments/7?structure=1", {
      "GET /api/arguments/:id": () => json({ ...ARGUMENT, claims: [] }),
      "POST /api/arguments/:id/structure": () => json([]),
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
    expect(await within(await claimsRegion()).findByText("Could not structure the argument.")).toBeTruthy()
    fireEvent.click(within(await claimsRegion()).getByRole("button", { name: "Try again" }))
    await waitFor(() => expect(attempts).toBe(2))
  })
})

describe("criterion 12: claim tree", () => {
  it("shows Find reading only on flagged claims, and Reading saved where a reading exists", async () => {
    renderApp("#/arguments/7", { "GET /api/arguments/:id": () => json(ARGUMENT) })
    await within(await claimsRegion()).findByText("Coffee improves focus.")
    const findButtons = screen.getAllByRole("button", { name: "Find reading" })
    expect(findButtons.length).toBe(3)
    const holds = screen.getByText("Coffee is a drink.").closest("[data-slot='claim-row']")!
    expect(within(holds as HTMLElement).queryByRole("button", { name: "Find reading" })).toBeNull()
    const saved = screen.getByText("Dose matters.").closest("[data-slot='claim-row']") as HTMLElement
    expect(within(saved).getByText("Reading saved")).toBeTruthy()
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
    fireEvent.click(within(first).getByRole("button", { name: "Find reading" }))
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
