import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { ArgumentsPage } from "@/pages/ArgumentsPage"
import { ARGUMENT_ROWS } from "@/test/api-fixtures"
import { deferred, json, stubApi } from "@/test/fake-api"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.location.hash = ""
})

describe("criterion 9: arguments list", () => {
  it("shows a row for each argument from the API, with its counts", async () => {
    stubApi({ "GET /api/arguments": () => json(ARGUMENT_ROWS) })
    render(<ArgumentsPage />)
    const row = (await screen.findByText("Coffee improves focus")).closest("a")!
    expect(row.getAttribute("href")).toBe("#/arguments/7")
    expect(within(row).getByText(/2 flagged claims/)).toBeTruthy()
    expect(within(row).getByText(/1 bookmark/)).toBeTruthy()
    expect(screen.getByText("Cities should build more housing")).toBeTruthy()
  })

  it("empty state shows only the message; the header New argument link is the one action (A2)", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<ArgumentsPage />)
    await screen.findByText("No arguments yet. Start by creating a new argument.")
    expect(screen.queryAllByRole("button").length).toBe(0)
    const links = screen.getAllByRole("link", { name: "New argument" })
    expect(links.length).toBe(1)
    expect(links[0].getAttribute("href")).toBe("#/arguments/new")
  })

  it("empty state message is 14px on the page (A4)", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<ArgumentsPage />)
    const message = await screen.findByText("No arguments yet. Start by creating a new argument.")
    expect(message.className).toContain("text-sm")
    expect(message.className).not.toContain("text-[13px]")
  })

  it("shows placeholder rows while loading", () => {
    stubApi({ "GET /api/arguments": () => new Promise<Response>(() => {}) })
    const { container } = render(<ArgumentsPage />)
    expect(container.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThanOrEqual(3)
  })

  it("shows an error line with Try again, and Try again loads the list again", async () => {
    const attempt = deferred<Response>()
    let calls = 0
    stubApi({
      "GET /api/arguments": () => {
        calls += 1
        return calls === 1 ? json({ error: "internal error" }, 500) : attempt.promise.then(() => json(ARGUMENT_ROWS))
      },
    })
    render(<ArgumentsPage />)
    const message = await screen.findByText("Could not load your arguments.")
    expect(message.className).toContain("text-sm")
    expect(message.className).not.toContain("text-[13px]")
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    await waitFor(() => expect(calls).toBe(2))
    attempt.resolve(json(ARGUMENT_ROWS))
    expect(await screen.findByText("Coffee improves focus")).toBeTruthy()
  })

  it("shows the error line on 401 rather than an empty list", async () => {
    stubApi({ "GET /api/arguments": () => json({}, 401) })
    render(<ArgumentsPage />)
    expect(await screen.findByText("Could not load your arguments.")).toBeTruthy()
    expect(screen.queryByText("No arguments yet. Start by creating a new argument.")).toBeNull()
  })
})
