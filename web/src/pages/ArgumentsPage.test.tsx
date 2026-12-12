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

  it("shows an empty state with a New argument action", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<ArgumentsPage />)
    expect(await screen.findByText("No arguments yet. Start by creating a new argument.")).toBeTruthy()
    expect(screen.getByRole("button", { name: "New argument" })).toBeTruthy()
  })

  it("shows placeholder rows while loading", () => {
    stubApi({ "GET /api/arguments": () => new Promise<Response>(() => {}) })
    const { container } = render(<ArgumentsPage />)
    expect(container.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThanOrEqual(3)
  })

  it("shows an error line with Retry, and Retry loads the list again", async () => {
    const attempt = deferred<Response>()
    let calls = 0
    stubApi({
      "GET /api/arguments": () => {
        calls += 1
        return calls === 1 ? json({ error: "internal error" }, 500) : attempt.promise.then(() => json(ARGUMENT_ROWS))
      },
    })
    render(<ArgumentsPage />)
    expect(await screen.findByText("Could not load your arguments.")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Retry" }))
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
