import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { SettingsPage } from "@/pages/SettingsPage"
import { deferred, json, stubApi } from "@/test/fake-api"

const SETTINGS = {
  stages: {
    structure: { model: "anthropic:claude-haiku-5-5", effort: "low" },
    plan: { model: "anthropic:claude-haiku-5-5", effort: "low" },
    select: { model: "anthropic:claude-sonnet-5-5", effort: "medium" },
  },
  models: ["anthropic:claude-haiku-5-5", "anthropic:claude-sonnet-5-5", "anthropic:claude-opus-5-5"],
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function pick(combobox: HTMLElement, option: string) {
  fireEvent.click(combobox)
  const item = screen.getByRole("option", { name: option })
  fireEvent.pointerDown(item)
  fireEvent.pointerUp(item)
  fireEvent.click(item)
}

describe("settings page heading", () => {
  it("renders the h1 as Model settings", async () => {
    stubApi({ "GET /api/settings": () => json(SETTINGS) })
    render(<SettingsPage />)
    expect(screen.getByRole("heading", { level: 1, name: "Model settings" })).toBeTruthy()
  })
})

describe("AC11: settings page", () => {
  it("shows three stage rows, each with a Model and an Effort control", async () => {
    stubApi({ "GET /api/settings": () => json(SETTINGS) })
    render(<SettingsPage />)
    for (const stage of ["Structuring", "Search planning", "Selection (reads abstracts)"]) {
      const row = await screen.findByRole("region", { name: stage })
      expect(within(row).getByRole("combobox", { name: "Model" })).toBeTruthy()
      expect(within(row).getByRole("combobox", { name: "Effort" })).toBeTruthy()
    }
    expect(screen.queryByRole("button", { name: /save/i })).toBeNull()
  })

  it("saves a changed effort at once with PUT /api/settings/:stage, and has no save button", async () => {
    const fetchMock = stubApi({
      "GET /api/settings": () => json(SETTINGS),
      "PUT /api/settings/:stage": (req) => json(req.body),
    })
    render(<SettingsPage />)
    const row = await screen.findByRole("region", { name: "Search planning" })
    pick(within(row).getByRole("combobox", { name: "Effort" }), "High")

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/settings/plan",
        expect.objectContaining({ method: "PUT", body: JSON.stringify({ model: "anthropic:claude-haiku-5-5", effort: "high" }) }),
      ),
    )
    expect(within(row).getByRole("combobox", { name: "Effort" }).textContent).toContain("High")
    expect(screen.queryByRole("button", { name: /save/i })).toBeNull()
  })
})

describe("fix round 1: overlapping changes", () => {
  it("a failed change restores only its own stage, not a later change that saved", async () => {
    const structure = deferred<Response>()
    stubApi({
      "GET /api/settings": () => json(SETTINGS),
      "PUT /api/settings/:stage": (req) =>
        req.params.stage === "structure" ? structure.promise : json(req.body),
    })
    render(<SettingsPage />)
    const structureRow = await screen.findByRole("region", { name: "Structuring" })
    const planRow = await screen.findByRole("region", { name: "Search planning" })

    pick(within(structureRow).getByRole("combobox", { name: "Model" }), "claude-sonnet-5-5")
    pick(within(planRow).getByRole("combobox", { name: "Effort" }), "High")
    await vi.waitFor(() =>
      expect(within(planRow).getByRole("combobox", { name: "Effort" }).textContent).toContain("High"),
    )
    await new Promise((r) => setTimeout(r, 20))

    structure.resolve(new Response(null, { status: 500 }))
    expect(await screen.findByText("Could not save that choice. Try again.")).toBeTruthy()
    expect(within(planRow).getByRole("combobox", { name: "Effort" }).textContent).toContain("High")
    expect(within(structureRow).getByRole("combobox", { name: "Model" }).textContent).toContain("claude-haiku-5-5")
  })
})
