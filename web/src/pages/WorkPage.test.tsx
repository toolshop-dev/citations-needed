import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, within } from "@testing-library/react"
import { WorkPage } from "@/pages/WorkPage"
import { json, stubApi } from "@/test/fake-api"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const WORK = {
  id: 7,
  title: "Caffeine and attention",
  doi: "10.1000/W1",
  openalexId: "W1",
  arguments: [{ id: 3, title: "Coffee improves focus" }],
  claims: [{ id: 12, text: "Caffeine blocks adenosine.", argumentId: 3, argumentTitle: "Coffee improves focus" }],
  bookmarks: [{ id: 2, claimText: "Caffeine blocks adenosine.", argumentTitle: "Coffee improves focus", createdAt: "2026-12-05T09:00:00.000Z" }],
}

describe("AC12: the work view", () => {
  it("shows the title and DOI, and lists the arguments, claims and bookmarks with their links", async () => {
    stubApi({ "GET /api/works/:id": () => json(WORK) })
    render(<WorkPage id="7" />)

    expect(await screen.findByRole("heading", { name: "Caffeine and attention" })).toBeTruthy()
    expect(screen.getByText("10.1000/W1")).toBeTruthy()

    const args = screen.getByRole("region", { name: "Arguments" })
    expect(within(args).getByRole("link", { name: "Coffee improves focus" }).getAttribute("href")).toBe("#/arguments/3")

    const claims = screen.getByRole("region", { name: "Claims" })
    expect(within(claims).getByRole("link", { name: "Caffeine blocks adenosine." }).getAttribute("href")).toBe("#/arguments/3?claim=12")

    const bookmarks = screen.getByRole("region", { name: "Bookmarks" })
    expect(within(bookmarks).getByRole("link", { name: "Caffeine blocks adenosine." }).getAttribute("href")).toBe("#/bookmarks/2")
  })

  it("sets the work title in the heading face, not font-serif", async () => {
    stubApi({ "GET /api/works/:id": () => json(WORK) })
    render(<WorkPage id="7" />)
    const title = await screen.findByRole("heading", { name: "Caffeine and attention" })
    expect(title.classList).toContain("font-heading")
    expect(title.classList).not.toContain("font-serif")
  })

  it('shows "Not used yet." in each list that is empty', async () => {
    stubApi({ "GET /api/works/:id": () => json({ ...WORK, arguments: [], claims: [], bookmarks: [] }) })
    render(<WorkPage id="7" />)

    expect(await screen.findAllByText("Not used yet.")).toHaveLength(3)
  })

  it("shows a failure message when the work does not load", async () => {
    stubApi({ "GET /api/works/:id": () => json({ error: "not found" }, 404) })
    render(<WorkPage id="99" />)

    expect(await screen.findByRole("alert")).toBeTruthy()
    expect(screen.getByText("Could not load this work.")).toBeTruthy()
  })
})
