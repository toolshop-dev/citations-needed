import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { BookmarksPage } from "@/pages/BookmarksPage"
import { BOOKMARK_ROWS } from "@/test/api-fixtures"
import { stubApi } from "@/test/fake-api"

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
      venue: "", access: "open access", abstract: "", doi: null, claimText: "A claim", argumentTitle: "Arg", createdAt: "2026-01-01T00:00:00Z",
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
      venue: "", access: "open access", abstract: "", doi: null, claimText: "A claim", argumentTitle: "Arg", createdAt: "2026-01-01T00:00:00Z",
    }
    render(<BookmarksPage id="b8" bookmarks={[row]} status="ready" onChanged={() => {}} />)
    const remove = screen.getByRole("button", { name: "Remove bookmark" })
    expect(remove.className).toContain("text-parchment-destructive-ink")
    expect(remove.className).not.toMatch(/(^|\s)text-destructive(\s|$)/)
  })
})

describe("AC13: the work a bookmark belongs to", () => {
  it("shows Used in with a link to the work when the bookmark has a workId", () => {
    const row = { ...toItem(BOOKMARK_ROWS[0]), workId: 7 }
    render(<BookmarksPage id="2" bookmarks={[row]} status="ready" onChanged={() => {}} />)
    const detail = screen.getByRole("article")
    expect(within(detail).getByText("Used in")).toBeTruthy()
    expect(within(detail).getByRole("link", { name: "Every use of this work" }).getAttribute("href")).toBe("#/works/7")
  })

  it("shows no Used in section when the bookmark has no workId", () => {
    render(<BookmarksPage id="2" bookmarks={BOOKMARK_ROWS.map(toItem)} status="ready" onChanged={() => {}} />)
    const detail = screen.getByRole("article")
    expect(within(detail).queryByText("Used in")).toBeNull()
  })
})
