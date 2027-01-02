import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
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
    expect(screen.getByRole("heading", { name: "No bookmarks yet" })).toBeTruthy()
    expect(screen.getByText("Open a claim’s reading list and bookmark a result to save it here.")).toBeTruthy()
    expect(screen.getByRole("link", { name: "Browse arguments" }).getAttribute("href")).toBe("#/arguments/all")
  })

  it("shows the detail for the selected bookmark: title, claim, access and abstract", () => {
    render(<BookmarksPage id="2" bookmarks={BOOKMARK_ROWS.map(toItem)} status="ready" onChanged={() => {}} />)
    const detail = screen.getByRole("article")
    expect(within(detail).getByRole("link", { name: "Caffeine and attention" }).getAttribute("href")).toBe("https://example.org/W1")
    expect(within(detail).getByText("Bookmarked for:")).toBeTruthy()
    expect(within(detail).getByText("Caffeine blocks adenosine.")).toBeTruthy()
    expect(within(detail).getByText("Open access (follow the link to the free copy)")).toBeTruthy()
    expect(within(detail).getByRole("button", { name: "⌄ Show full abstract" }).textContent).toBe("⌄  Show full abstract")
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
      venue: "", type: null, citations: null, access: "open access", abstract: "", doi: null, claimText: "A claim", argumentTitle: "Arg", createdAt: "2026-01-01T00:00:00Z", status: "to_read" as const, provenance: null,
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
      venue: "", type: null, citations: null, access: "open access", abstract: "", doi: null, claimText: "A claim", argumentTitle: "Arg", createdAt: "2026-01-01T00:00:00Z", status: "to_read" as const, provenance: null,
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
    fireEvent.click(screen.getByRole("button", { name: /Show full abstract/ }))
    expect(screen.getByRole("button", { name: /Hide full abstract/ })).toBeTruthy()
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
    pick(screen.getByRole("combobox", { name: "Evidence type" }), "Statistic needed")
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

  it("shows the list or the detail, not both; the detail's masthead is Bookmarks › Saved reading with the work title", async () => {
    setViewport(390)
    stubApi({ "GET /api/bookmarks/:id": () => json(DETAIL) })
    const { unmount } = render(<BookmarksPage id={null} bookmarks={BOOKMARK_ROWS.map(toItem)} status="ready" onChanged={() => {}} />)
    expect(screen.getAllByRole("button", { name: /For:/ })).toHaveLength(2)
    expect(screen.queryByRole("button", { name: /Bookmarks$/ })).toBeNull()
    unmount()

    render(<BookmarksPage id="2" bookmarks={BOOKMARK_ROWS.map(toItem)} status="ready" onChanged={() => {}} />)
    // The back link is the breadcrumb's "Bookmarks", not a button, and the crumbs read Bookmarks, then Saved reading.
    expect(screen.queryByRole("button", { name: "← Bookmarks" })).toBeNull()
    expect(screen.getByRole("link", { name: "Bookmarks" }).getAttribute("href")).toBe("#/bookmarks")
    expect(screen.getByRole("navigation", { name: "Breadcrumb" }).textContent).toBe("BookmarksSaved reading")
    const selectedTitle = BOOKMARK_ROWS.find((row) => String(row.id) === "2")?.title ?? ""
    expect(selectedTitle).not.toBe("")
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain(selectedTitle)
    expect(screen.queryAllByRole("button", { name: /For:/ })).toHaveLength(0)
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
  it("shows no Used in section, even when the bookmark has a workId", () => {
    const first = BOOKMARK_ROWS.map(toItem)[0]
    render(<BookmarksPage id={first.id} bookmarks={[{ ...first, workId: 7 }]} status="ready" onChanged={() => {}} />)
    const detail = screen.getByRole("article")
    expect(within(detail).queryByText("Used in")).toBeNull()
    expect(within(detail).queryByRole("link", { name: "Every use of this work" })).toBeNull()
  })
})

// The bookmark is linked to passage 9 ("Coffee") of argument 7.
const DETAIL_WITH_PASSAGE = {
  ...DETAIL,
  argumentId: 7,
  passages: [{ id: 9, start: 0, end: 6, quote: "Coffee", status: "found" }],
}

describe("passages and their link control are not on the bookmarks page", () => {
  it("does not fetch the argument, and shows no Passages list or link control", async () => {
    const fetchMock = stubApi({
      "GET /api/bookmarks/:id": () => json(DETAIL_WITH_PASSAGE),
      "GET /api/arguments/:id": () => json({ id: 7, title: "Coffee improves focus", text: "", claims: [], spans: [] }),
    })
    render(<BookmarksPage id="2" bookmarks={BOOKMARK_ROWS.map(toItem)} status="ready" onChanged={() => {}} />)
    await screen.findByText("Check the sample size.")
    expect(fetchMock).not.toHaveBeenCalledWith("/api/arguments/7", expect.anything())
    expect(screen.queryByRole("list", { name: "Passages" })).toBeNull()
    expect(screen.queryByText("Coffee")).toBeNull()
    expect(screen.queryByRole("combobox", { name: "Passage to link" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Link passage" })).toBeNull()
  })
})

describe("R10: export", () => {
  const EXPORT = {
    version: 1,
    exportedAt: "2026-12-27T14:00:00.000Z",
    bookmarks: [{ id: 2, title: "Caffeine and attention", notes: [{ text: "Check the sample size.", savedAt: "2026-12-06T10:00:00.000Z" }] }],
  }

  afterEach(() => {
    vi.restoreAllMocks()
    delete (URL as { createObjectURL?: unknown }).createObjectURL
    delete (URL as { revokeObjectURL?: unknown }).revokeObjectURL
  })

  // jsdom has no object URLs and follows no downloads, so both are recorded here.
  function recordDownloads() {
    const blobs: Blob[] = []
    const names: string[] = []
    URL.createObjectURL = (blob) => {
      blobs.push(blob as Blob)
      return "blob:export"
    }
    URL.revokeObjectURL = () => {}
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download)
    })
    return { blobs, names }
  }

  it("downloads the server's export as a dated JSON file", async () => {
    const { blobs, names } = recordDownloads()
    stubApi({ "GET /api/bookmarks/export": () => json(EXPORT) })
    render(<BookmarksPage id={null} bookmarks={BOOKMARK_ROWS.map(toItem)} status="ready" onChanged={() => {}} />)
    fireEvent.click(screen.getByRole("button", { name: "Export all bookmarks" }))
    await vi.waitFor(() => expect(names).toEqual(["citations-needed-bookmarks-2026-12-27.json"]))
    expect(blobs[0].type).toBe("application/json")
    expect(JSON.parse(await blobs[0].text())).toEqual(EXPORT)
  })

  it("says so when the export fails, downloads nothing, and can be tried again", async () => {
    const { names } = recordDownloads()
    stubApi({ "GET /api/bookmarks/export": () => new Response(null, { status: 500 }) })
    render(<BookmarksPage id={null} bookmarks={BOOKMARK_ROWS.map(toItem)} status="ready" onChanged={() => {}} />)
    fireEvent.click(screen.getByRole("button", { name: "Export all bookmarks" }))
    expect((await screen.findByRole("alert")).textContent).toBe("Could not export your bookmarks. Try again.")
    expect(names).toEqual([])
    expect((screen.getByRole("button", { name: "Export all bookmarks" }) as HTMLButtonElement).disabled).toBe(false)
  })

  it("offers no export when there are no bookmarks", () => {
    render(<BookmarksPage id={null} bookmarks={[]} status="ready" onChanged={() => {}} />)
    expect(screen.queryByRole("button", { name: /Export/ })).toBeNull()
  })
})
