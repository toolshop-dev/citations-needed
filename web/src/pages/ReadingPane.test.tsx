import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { BOOKMARK_ROWS, CANDIDATE_A, CANDIDATE_B, readingFixture } from "@/test/api-fixtures"
import { deferred, json, stubApi, type Routes } from "@/test/fake-api"
import { shortDateTime } from "@/lib/format"

const debug = vi.hoisted(() => ({ on: false }))
vi.mock("@/lib/debug", () => ({
  get SHOW_DEBUG_SOURCES() {
    return debug.on
  },
}))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.location.hash = ""
  debug.on = false
})

const ARGUMENT = {
  id: 7,
  title: "Coffee improves focus",
  text: "Coffee improves focus and needs a source.",
  claims: [
    { id: "1", text: "Coffee improves focus.", evidence: "source", note: "", recency: "either", hasReading: false },
    { id: "4", text: "Dose matters.", evidence: "logic_gap", note: "", recency: "either", hasReading: true },
    { id: "5", text: "Tea is calming.", evidence: "statistic", note: "", recency: "either", hasReading: false },
  ],
}

function renderApp(routes: Routes, bookmarks: unknown[] = BOOKMARK_ROWS) {
  window.location.hash = "#/arguments/7"
  const fetchMock = stubApi({
    "GET /api/bookmarks": () => json(bookmarks),
    "GET /api/session": () => json({ status: "ok" }),
    "GET /api/arguments/:id": () => json(ARGUMENT),
    ...routes,
  })
  render(
    <TooltipProvider>
      <App />
    </TooltipProvider>,
  )
  return fetchMock
}

const paneOf = () => screen.findByRole("complementary", { name: "Reading" })
const rowOf = (text: string) => screen.getByText(text).closest("[data-slot='claim-row']") as HTMLElement
const findReadingOn = (text: string) => within(rowOf(text)).getByRole("button", { name: "Find reading →" })

describe("B3: the reading pane's sources and the bypass", () => {
  // The source lines and the bypass button are debug aids, shown only with VITE_DEBUG_SOURCES=true.
  beforeEach(() => {
    debug.on = true
  })

  it("hides the source lines and the bypass button by default", async () => {
    debug.on = false
    renderApp({ "GET /api/claims/:id/reading": () => json(readingFixture({ runId: 40 })) })
    await screen.findByText("Dose matters.")
    fireEvent.click(findReadingOn("Dose matters."))
    const pane = await paneOf()
    await within(pane).findByRole("link", { name: "Caffeine and attention" })
    expect(within(pane).queryByText(/Fresh call at|From cache, saved|Source not recorded/)).toBeNull()
    expect(within(pane).queryByRole("button", { name: "Search again without cache" })).toBeNull()
  })

  it("shows where the plan and select replies came from, with the time of each", async () => {
    renderApp({ "GET /api/claims/:id/reading": () => json(readingFixture({ runId: 40 })) })
    await screen.findByText("Dose matters.")
    fireEvent.click(findReadingOn("Dose matters."))
    const pane = await paneOf()
    const stages = readingFixture().stages!
    expect(await within(pane).findByText(`Plan: From cache, saved ${shortDateTime(stages.plan.calledAt)}`)).toBeTruthy()
    expect(within(pane).getByText(`Select: Fresh call at ${shortDateTime(stages.select!.calledAt)}`)).toBeTruthy()
  })

  it("shows Source not recorded for a run saved before the sources were kept", async () => {
    renderApp({ "GET /api/claims/:id/reading": () => json(readingFixture({ runId: 40, stages: null })) })
    await screen.findByText("Dose matters.")
    fireEvent.click(findReadingOn("Dose matters."))
    const pane = await paneOf()
    expect(await within(pane).findByText("Source not recorded")).toBeTruthy()
  })

  it("Search again without cache posts the reading route with ?bypassCache=true", async () => {
    const fetchMock = renderApp({ "POST /api/claims/:id/reading": () => json(readingFixture()) })
    await screen.findByText("Tea is calming.")
    fireEvent.click(findReadingOn("Tea is calming."))
    const pane = await paneOf()
    await within(pane).findByRole("link", { name: "Caffeine and attention" })
    fireEvent.click(within(pane).getByRole("button", { name: "Search again without cache" }))
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url, init]) => String(url) === "/api/claims/5/reading?bypassCache=true" && (init as RequestInit)?.method === "POST")).toBe(true),
    )
  })
})

describe("criterion 11: a failed reading shows the server message and the request ID", () => {
  it("the pane's error text names the server's message and the request ID", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    renderApp({
      "POST /api/claims/:id/reading": () => json({ error: "the reading stage failed", requestId: "req-42" }, 502),
    })
    await screen.findByText("Tea is calming.")
    fireEvent.click(findReadingOn("Tea is calming."))
    const pane = await paneOf()
    const alert = await within(pane).findByRole("alert")
    expect(alert.textContent).toContain("the reading stage failed")
    expect(alert.textContent).toContain("req-42")
  })

  it("says the catalogue did not respond, and keeps the server detail", async () => {
    renderApp({ "POST /api/claims/:id/reading": () => json({ error: "catalogue down" }, 500) })
    await screen.findByText("Tea is calming.")
    fireEvent.click(findReadingOn("Tea is calming."))
    const pane = await paneOf()
    expect(await within(pane).findByText(/Could not find reading: the catalogue did not respond\./)).toBeTruthy()
    expect(within(pane).queryByText("Could not find reading for this claim.")).toBeNull()
  })
})

describe("criterion 13: reading pane", () => {
  it("opens at once on a saved reading, without a search", async () => {
    const fetchMock = renderApp({
      "GET /api/claims/:id/reading": () => json(readingFixture({ runId: 40 })),
    })
    await screen.findByText("Dose matters.")
    fireEvent.click(findReadingOn("Dose matters."))
    const pane = await paneOf()
    expect(await within(pane).findByRole("link", { name: "Caffeine and attention" })).toBeTruthy()
    const posted = fetchMock.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === "POST")
    expect(posted).toHaveLength(0)
  })

  it("Search again posts a new search and shows its result", async () => {
    let posts = 0
    renderApp({
      "POST /api/claims/:id/reading": () => {
        posts += 1
        return json(readingFixture({ runId: 50 + posts }))
      },
    })
    await screen.findByText("Tea is calming.")
    fireEvent.click(findReadingOn("Tea is calming."))
    const pane = await paneOf()
    await within(pane).findByRole("link", { name: "Caffeine and attention" })
    fireEvent.click(within(pane).getByRole("button", { name: "Search again" }))
    await waitFor(() => expect(posts).toBe(2))
  })

  it("Escape closes the pane", async () => {
    renderApp({ "POST /api/claims/:id/reading": () => json(readingFixture()) })
    await screen.findByText("Tea is calming.")
    fireEvent.click(findReadingOn("Tea is calming."))
    await paneOf()
    fireEvent.keyDown(document, { key: "Escape" })
    await waitFor(() => expect(screen.queryByRole("complementary", { name: "Reading" })).toBeNull())
  })

  it("opening another claim cancels the first search, so its result is never shown", async () => {
    const first = deferred<Response>()
    const second = deferred<Response>()
    let call = 0
    renderApp({
      "POST /api/claims/:id/reading": () => {
        call += 1
        return call === 1 ? first.promise : second.promise
      },
    })
    await screen.findByText("Tea is calming.")
    fireEvent.click(findReadingOn("Coffee improves focus."))
    await paneOf()
    fireEvent.click(findReadingOn("Tea is calming."))
    second.resolve(json(readingFixture({ queries: ["tea second"], candidates: [CANDIDATE_B], selected: [{ item: CANDIDATE_B, why: "second", alsoSurfacedFor: [] }] })))
    expect(await within(await paneOf()).findByRole("link", { name: "Second study" })).toBeTruthy()
    first.resolve(json(readingFixture({ selected: [{ item: CANDIDATE_A, why: "first", alsoSurfacedFor: [] }] })))
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByRole("link", { name: "Caffeine and attention" })).toBeNull()
  })
})

describe("criterion 14: result card and fallback list", () => {
  it("shows Few strong matches with the fallback list when fewer than two results", async () => {
    renderApp({
      "POST /api/claims/:id/reading": () =>
        json(readingFixture({ selected: [{ item: CANDIDATE_A, why: "only one", alsoSurfacedFor: [] }] })),
    })
    await screen.findByText("Tea is calming.")
    fireEvent.click(findReadingOn("Tea is calming."))
    const pane = await paneOf()
    expect(await within(pane).findByText("Few strong matches. Try these by hand.")).toBeTruthy()
    expect(within(pane).queryByText("Try these searches by hand")).toBeNull()
    expect(within(pane).getByRole("link", { name: "caffeine attention trial" })).toBeTruthy()
  })

  it("Bookmark posts the bookmark, then shows the pressed bookmark icon", async () => {
    let saved = false
    const fetchMock = renderApp(
      {
        "POST /api/claims/:id/reading": () => json(readingFixture()),
        "POST /api/bookmarks": () => {
          saved = true
          return json({ id: 9 }, 201)
        },
      },
      [],
    )
    // Re-serve the bookmark list once the POST has happened, as the server would.
    fetchMock.mockImplementation(async (input: string | URL, init?: RequestInit) => {
      const url = String(input)
      const method = (init?.method ?? "GET").toUpperCase()
      if (url === "/api/bookmarks" && method === "GET") {
        return json(saved ? [{ ...BOOKMARK_ROWS[0], id: 9, runId: 41, openalexId: "W2" }] : [])
      }
      if (url === "/api/bookmarks" && method === "POST") {
        saved = true
        return json({ id: 9 }, 201)
      }
      if (url === "/api/arguments/7") return json(ARGUMENT)
      if (url === "/api/claims/5/reading") return json(readingFixture())
      throw new Error(`unexpected ${method} ${url}`)
    })
    await screen.findByText("Tea is calming.")
    fireEvent.click(findReadingOn("Tea is calming."))
    const pane = await paneOf()
    fireEvent.click((await within(pane).findAllByRole("button", { name: /^Bookmark: / }))[1])
    expect(await within(pane).findByRole("button", { name: /^Remove bookmark: / })).toBeTruthy()
    const post = fetchMock.mock.calls.find(([url, init]) => String(url) === "/api/bookmarks" && (init as RequestInit).method === "POST")
    expect(JSON.parse(String((post![1] as RequestInit).body))).toEqual({ runId: 41, openalexId: "W2" })
  })

  it("the pressed bookmark icon deletes the bookmark", async () => {
    const fetchMock = renderApp({
      "POST /api/claims/:id/reading": () => json(readingFixture()),
      "DELETE /api/bookmarks/:id": () => new Response(null, { status: 204 }),
    })
    await screen.findByText("Tea is calming.")
    fireEvent.click(findReadingOn("Tea is calming."))
    const pane = await paneOf()
    // The first result is already bookmarked in BOOKMARK_ROWS (run 41, W1).
    fireEvent.click(await within(pane).findByRole("button", { name: /^Remove bookmark: / }))
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url, init]) => String(url) === "/api/bookmarks/2" && (init as RequestInit).method === "DELETE")).toBe(true),
    )
  })
})

describe("AC17: reading pane at phone width", () => {
  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia
  })

  it("opens as a page under the app header (not a dialog), and closes from its Close reading action", async () => {
    window.matchMedia = ((query: string) => ({
      matches: /max-width:\s*767px/.test(query),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia
    renderApp({ "GET /api/claims/:id/reading": () => json(readingFixture({ runId: 40 })) })
    await screen.findByText("Dose matters.")
    fireEvent.click(findReadingOn("Dose matters."))
    const reading = await paneOf()
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(reading.className).toContain("bg-parchment-paper")
    expect(reading.className).not.toContain("fixed")
    fireEvent.click(within(reading).getByRole("button", { name: "Close reading" }))
    await waitFor(() => expect(screen.queryByRole("complementary", { name: "Reading" })).toBeNull())
  })
})
