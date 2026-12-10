import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { BookmarksPage } from "@/pages/BookmarksPage"
import { BOOKMARK_ROWS } from "@/test/api-fixtures"
import { json, stubApi } from "@/test/fake-api"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.location.hash = ""
})

describe("criterion 15: bookmarks view", () => {
  it("shows a row per bookmark from the API, with no selection line until one is picked", () => {
    render(<BookmarksPage id={null} bookmarks={BOOKMARK_ROWS.map(toItem)} status="ready" onChanged={() => {}} />)
    expect(screen.getByText("Caffeine and attention")).toBeTruthy()
    expect(screen.getByText("Second study")).toBeTruthy()
    expect(screen.getByText("Select a bookmark to see its details and notes.")).toBeTruthy()
  })

  it("shows the empty state text when there are no bookmarks", () => {
    render(<BookmarksPage id={null} bookmarks={[]} status="ready" onChanged={() => {}} />)
    expect(screen.getByText("No bookmarks yet.")).toBeTruthy()
    expect(screen.getByText("Open Find reading on a claim, then bookmark a result.")).toBeTruthy()
  })

  it("shows the detail for the selected bookmark: title, claim, access and abstract", () => {
    render(<BookmarksPage id="2" bookmarks={BOOKMARK_ROWS.map(toItem)} status="ready" onChanged={() => {}} />)
    const detail = screen.getByRole("article")
    expect(within(detail).getByRole("link", { name: "Caffeine and attention" }).getAttribute("href")).toBe("https://example.org/W1")
    expect(within(detail).getByText("Bookmarked for:")).toBeTruthy()
    expect(within(detail).getByText("Caffeine blocks adenosine.")).toBeTruthy()
    expect(within(detail).getByText("Open access (follow the link to the free copy)")).toBeTruthy()
    expect(within(detail).getByText("Show abstract")).toBeTruthy()
  })

  it("selecting a row navigates to its detail", () => {
    render(<BookmarksPage id={null} bookmarks={BOOKMARK_ROWS.map(toItem)} status="ready" onChanged={() => {}} />)
    fireEvent.click(screen.getByRole("button", { name: /Second study/ }))
    expect(window.location.hash).toBe("#/bookmarks/1")
  })

  it("Remove bookmark deletes it, then reports the change", async () => {
    const fetchMock = stubApi({ "DELETE /api/bookmarks/:id": () => new Response(null, { status: 204 }) })
    const onChanged = vi.fn()
    render(<BookmarksPage id="2" bookmarks={BOOKMARK_ROWS.map(toItem)} status="ready" onChanged={onChanged} />)
    fireEvent.click(screen.getByRole("button", { name: "Remove bookmark" }))
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(fetchMock).toHaveBeenCalledWith("/api/bookmarks/2", expect.objectContaining({ method: "DELETE" }))
  })
})

function toItem(row: (typeof BOOKMARK_ROWS)[number]) {
  return { ...row, id: String(row.id) }
}

describe("F3: bookmark links", () => {
  it("renders no link to a javascript: URL on the selected bookmark, and shows the title as text", () => {
    const bad = {
      id: "b9", runId: 1, openalexId: "W9", title: "Unsafe title", url: "javascript:alert(1)", authors: "", year: "2024",
      venue: "", access: "open access", abstract: "", doi: null, claimText: "A claim", argumentTitle: "Arg", createdAt: "2026-01-01T00:00:00Z", status: "to_read" as const, provenance: null,
    }
    render(<BookmarksPage id="b9" bookmarks={[bad]} status="ready" onChanged={() => {}} />)
    const detail = document.querySelector("article") as HTMLElement
    expect(within(detail).getByText("Unsafe title").tagName).toBe("P")
    expect(document.querySelector('a[href^="javascript:"]')).toBeNull()
  })
})

describe("N3: destructive text token", () => {
  it("uses the parchment destructive token for the remove action", () => {
    const row = {
      id: "b8", runId: 1, openalexId: "W8", title: "Some title", url: "https://example.org/W8", authors: "", year: "2024",
      venue: "", access: "open access", abstract: "", doi: null, claimText: "A claim", argumentTitle: "Arg", createdAt: "2026-01-01T00:00:00Z", status: "to_read" as const, provenance: null,
    }
    render(<BookmarksPage id="b8" bookmarks={[row]} status="ready" onChanged={() => {}} />)
    const remove = screen.getByRole("button", { name: "Remove bookmark" })
    expect(remove.className).toContain("text-parchment-destructive-ink")
    expect(remove.className).not.toMatch(/(^|\s)text-destructive(\s|$)/)
  })
})

// A detail as GET /api/bookmarks/:id returns it, for the bookmark with id 2.
const DETAIL = {
  ...BOOKMARK_ROWS[0],
  id: 2,
  notes: [{ id: 5, text: "Check the sample size.", savedAt: "2026-12-06T10:00:00.000Z" }],
  crossReferences: {
    surfacedFor: [{ claimId: "9", text: "Caffeine blocks adenosine.", selected: true, current: true }],
    otherBookmarks: [],
  },
}

function setViewport(width: number) {
  window.matchMedia = ((query: string) => {
    const max = /max-width:\s*(\d+)px/.exec(query)
    return {
      matches: max ? width <= Number(max[1]) : false,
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

function pick(combobox: HTMLElement, option: string) {
  fireEvent.click(combobox)
  const item = screen.getByRole("option", { name: option })
  fireEvent.pointerDown(item)
  fireEvent.pointerUp(item)
  fireEvent.click(item)
}

describe("AC12: bookmark detail actions", () => {
  it("sends PATCH with the chosen status when the status control changes", async () => {
    const fetchMock = stubApi({
      "GET /api/bookmarks/:id": () => json(DETAIL),
      "PATCH /api/bookmarks/:id": (req) => json({ id: 2, status: (req.body as { status: string }).status }),
    })
    const onChanged = vi.fn()
    render(<BookmarksPage id="2" bookmarks={BOOKMARK_ROWS.map(toItem)} status="ready" onChanged={onChanged} />)
    await screen.findByText("Check the sample size.")
    fireEvent.click(screen.getByRole("button", { name: "Read" }))
    await vi.waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/bookmarks/2",
        expect.objectContaining({ method: "PATCH", body: JSON.stringify({ status: "read" }) }),
      ),
    )
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled())
  })

  it("adds a note with POST and deletes one with DELETE", async () => {
    const fetchMock = stubApi({
      "GET /api/bookmarks/:id": () => json(DETAIL),
      "POST /api/bookmarks/:id/notes": () => json({ id: 6 }, 201),
      "DELETE /api/bookmarks/:id/notes/:noteId": () => new Response(null, { status: 204 }),
    })
    render(<BookmarksPage id="2" bookmarks={BOOKMARK_ROWS.map(toItem)} status="ready" onChanged={() => {}} />)
    await screen.findByText("Check the sample size.")

    fireEvent.change(screen.getByRole("textbox", { name: "Note" }), { target: { value: "Ask the author" } })
    fireEvent.click(screen.getByRole("button", { name: "Add note" }))
    await vi.waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/bookmarks/2/notes",
        expect.objectContaining({ method: "POST", body: JSON.stringify({ text: "Ask the author" }) }),
      ),
    )

    fireEvent.click(screen.getByRole("button", { name: "Delete note" }))
    await vi.waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/bookmarks/2/notes/5", expect.objectContaining({ method: "DELETE" })),
    )
  })

  it("toggles the abstract, and shows How this was found closed by default", async () => {
    stubApi({ "GET /api/bookmarks/:id": () => json(DETAIL) })
    render(<BookmarksPage id="2" bookmarks={BOOKMARK_ROWS.map(toItem)} status="ready" onChanged={() => {}} />)
    await screen.findByText("Check the sample size.")
    fireEvent.click(screen.getByRole("button", { name: "Show abstract" }))
    expect(screen.getByRole("button", { name: "Hide abstract" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "How this was found" }).getAttribute("aria-expanded")).toBe("false")
  })
})

describe("AC13: bookmark title link", () => {
  it("is a plain title for a javascript: URL in the detail component, and a new-tab link for http(s)", async () => {
    const { BookmarkDetail } = await import("@/components/design/bookmark-detail")
    const { BOOKMARK_FIXTURE } = await import("@/test/bookmark-fixture")
    const noop = () => {}
    const props = { onStatusChange: noop, onAddNote: noop, onDeleteNote: noop, onRemove: noop, onOpenBookmark: noop }
    const { unmount } = render(<BookmarkDetail bookmark={{ ...BOOKMARK_FIXTURE, url: "javascript:alert(1)" }} {...props} />)
    expect(document.querySelector('a[href^="javascript:"]')).toBeNull()
    expect(screen.getByText(BOOKMARK_FIXTURE.title).tagName).toBe("P")
    unmount()

    render(<BookmarkDetail bookmark={BOOKMARK_FIXTURE} {...props} />)
    const link = screen.getByRole("link", { name: BOOKMARK_FIXTURE.title })
    expect(link.getAttribute("target")).toBe("_blank")
    expect(link.getAttribute("rel")).toContain("noopener")
  })
})

describe("AC14: bookmark filters", () => {
  const withEvidence = (row: (typeof BOOKMARK_ROWS)[number], evidence: string) => ({
    ...row,
    id: String(row.id),
    provenance: {
      why: "", claimPath: [], evidence, recency: null, gapNote: "", subClaims: [], queries: [], candidates: [],
      models: { plan: null, select: null }, argumentText: "", savedAt: row.createdAt,
    },
  })
  const rows = [withEvidence(BOOKMARK_ROWS[0], "statistic"), withEvidence(BOOKMARK_ROWS[1], "source")]

  it("filters by argument, combined with evidence type; Clear filters appears only when a filter is set", () => {
    render(<BookmarksPage id={null} bookmarks={rows} status="ready" onChanged={() => {}} />)
    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull()
    pick(screen.getByRole("combobox", { name: "Argument" }), "Tea")
    expect(screen.getAllByRole("button", { name: /For:/ })).toHaveLength(1)
    expect(screen.getByRole("button", { name: "Clear filters" })).toBeTruthy()
    pick(screen.getByRole("combobox", { name: "Evidence type" }), "statistic")
    expect(screen.getByText("No bookmarks match these filters.")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }))
    expect(screen.getAllByRole("button", { name: /For:/ })).toHaveLength(2)
    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull()
  })
})

describe("AC17: bookmarks at phone width", () => {
  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia
  })

  it("shows the list or the detail, not both, with Back to bookmarks", async () => {
    setViewport(390)
    stubApi({ "GET /api/bookmarks/:id": () => json(DETAIL) })
    const { unmount } = render(<BookmarksPage id={null} bookmarks={BOOKMARK_ROWS.map(toItem)} status="ready" onChanged={() => {}} />)
    expect(screen.getAllByRole("button", { name: /For:/ })).toHaveLength(2)
    expect(screen.queryByRole("button", { name: "Back to bookmarks" })).toBeNull()
    unmount()

    render(<BookmarksPage id="2" bookmarks={BOOKMARK_ROWS.map(toItem)} status="ready" onChanged={() => {}} />)
    expect(screen.getByRole("button", { name: "Back to bookmarks" })).toBeTruthy()
    expect(screen.queryAllByRole("button", { name: /For:/ })).toHaveLength(0)
    fireEvent.click(screen.getByRole("button", { name: "Back to bookmarks" }))
    expect(window.location.hash).toBe("#/bookmarks")
  })
})

describe("fix round 1: status change failures", () => {
  it("restores the server's status when the PATCH fails, and keeps the error line", async () => {
    stubApi({
      "GET /api/bookmarks/:id": () => json(DETAIL),
      "PATCH /api/bookmarks/:id": () => new Response(null, { status: 500 }),
    })
    render(<BookmarksPage id="2" bookmarks={BOOKMARK_ROWS.map(toItem)} status="ready" onChanged={() => {}} />)
    await screen.findByText("Check the sample size.")
    fireEvent.click(screen.getByRole("button", { name: "Read" }))
    expect(await screen.findByText("Could not save that change. Try again.")).toBeTruthy()
    await vi.waitFor(() =>
      expect(screen.getByRole("button", { name: "To read" }).getAttribute("aria-pressed")).toBe("true"),
    )
    expect(screen.getByRole("button", { name: "Read" }).getAttribute("aria-pressed")).toBe("false")
  })

  it("reloads the detail after a successful status change", async () => {
    const fetchMock = stubApi({
      "GET /api/bookmarks/:id": () => json(DETAIL),
      "PATCH /api/bookmarks/:id": (req) => json({ id: 2, status: (req.body as { status: string }).status }),
    })
    render(<BookmarksPage id="2" bookmarks={BOOKMARK_ROWS.map(toItem)} status="ready" onChanged={() => {}} />)
    await screen.findByText("Check the sample size.")
    const before = fetchMock.mock.calls.filter(([u, i]) => u === "/api/bookmarks/2" && ((i as RequestInit | undefined)?.method ?? "GET") === "GET").length
    fireEvent.click(screen.getByRole("button", { name: "Read" }))
    await vi.waitFor(() => {
      const after = fetchMock.mock.calls.filter(([u, i]) => u === "/api/bookmarks/2" && ((i as RequestInit | undefined)?.method ?? "GET") === "GET").length
      expect(after).toBeGreaterThan(before)
    })
  })
})

describe("AC13: the work a bookmark belongs to", () => {
  it("shows Used in with a link to the work when the bookmark has a workId", () => {
    const first = BOOKMARK_ROWS.map(toItem)[0]
    render(<BookmarksPage id={first.id} bookmarks={[{ ...first, workId: 7 }]} status="ready" onChanged={() => {}} />)
    const detail = screen.getByRole("article")
    expect(within(detail).getByText("Used in")).toBeTruthy()
    expect(within(detail).getByRole("link", { name: "Every use of this work" }).getAttribute("href")).toBe("#/works/7")
  })

  it("shows no Used in section when the bookmark has no workId", () => {
    const first = BOOKMARK_ROWS.map(toItem)[0]
    render(<BookmarksPage id={first.id} bookmarks={[first]} status="ready" onChanged={() => {}} />)
    const detail = screen.getByRole("article")
    expect(within(detail).queryByText("Used in")).toBeNull()
  })
})

// The bookmark is linked to passage 9 ("Coffee") of argument 7. Passage 10 ("Caffeine") is found and not yet linked;
// passage 11 is lost, so it is not offered.
const ARGUMENT_WITH_SPANS = {
  id: 7,
  title: "Coffee improves focus",
  text: "Coffee improves focus. Caffeine blocks adenosine.",
  claims: [],
  spans: [
    { id: 9, start: 0, end: 6, quote: "Coffee", status: "found", claims: [], bookmarks: [{ id: 2, title: "Caffeine and attention" }] },
    { id: 10, start: 23, end: 31, quote: "Caffeine", status: "found", claims: [], bookmarks: [] },
    { id: 11, start: 40, end: 44, quote: "Gone", status: "lost", claims: [], bookmarks: [] },
  ],
}

const DETAIL_WITH_PASSAGE = {
  ...DETAIL,
  argumentId: 7,
  passages: [{ id: 9, start: 0, end: 6, quote: "Coffee", status: "found" }],
}

describe("criterion B5 and B6: passages of a bookmark", () => {
  it("loads the argument of a bookmark that has one, and offers its found passages not yet linked", async () => {
    const fetchMock = stubApi({
      "GET /api/bookmarks/:id": () => json(DETAIL_WITH_PASSAGE),
      "GET /api/arguments/:id": () => json(ARGUMENT_WITH_SPANS),
    })
    render(<BookmarksPage id="2" bookmarks={BOOKMARK_ROWS.map(toItem)} status="ready" onChanged={() => {}} />)
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/arguments/7", expect.anything()))
    const select = await screen.findByRole("combobox", { name: "Passage to link" })
    const options = within(select).getAllByRole("option").map((o) => o.textContent)
    expect(options).toEqual(["Choose a passage", "Caffeine"])
  })

  it("lists the passages of the bookmark by their quotes", async () => {
    stubApi({
      "GET /api/bookmarks/:id": () => json(DETAIL_WITH_PASSAGE),
      "GET /api/arguments/:id": () => json(ARGUMENT_WITH_SPANS),
    })
    render(<BookmarksPage id="2" bookmarks={BOOKMARK_ROWS.map(toItem)} status="ready" onChanged={() => {}} />)
    const list = await screen.findByRole("list", { name: "Passages" })
    expect(within(list).getByText("Coffee")).toBeTruthy()
  })

  it("links the chosen passage to this bookmark with a POST to the span's links, then shows the reloaded detail", async () => {
    const fetchMock = stubApi({
      "GET /api/bookmarks/:id": () => json(DETAIL_WITH_PASSAGE),
      "GET /api/arguments/:id": () => json(ARGUMENT_WITH_SPANS),
      "POST /api/spans/:id/links": () => new Response(null, { status: 204 }),
    })
    render(<BookmarksPage id="2" bookmarks={BOOKMARK_ROWS.map(toItem)} status="ready" onChanged={() => {}} />)
    fireEvent.change(await screen.findByRole("combobox", { name: "Passage to link" }), { target: { value: "10" } })
    fireEvent.click(screen.getByRole("button", { name: "Link passage" }))
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/spans/10/links",
        expect.objectContaining({ method: "POST", body: JSON.stringify({ bookmarkId: 2 }) }),
      ),
    )
  })
})
