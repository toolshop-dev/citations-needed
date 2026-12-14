import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { NewArgumentPage } from "@/pages/NewArgumentPage"
import { BOOKMARK_ROWS } from "@/test/api-fixtures"
import { deferred, json, stubApi } from "@/test/fake-api"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.location.hash = ""
})

function typeAndSubmit(text: string) {
  const box = screen.getByRole("textbox")
  fireEvent.change(box, { target: { value: text } })
  fireEvent.keyDown(box, { key: "Enter" })
}

describe("criterion 10: New argument", () => {
  it("shows Write something first when empty text is submitted, and posts nothing", () => {
    const fetchMock = stubApi({})
    render(<NewArgumentPage />)
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" })
    expect(screen.getByText("Write something first.")).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("posts the argument, then opens the argument view with the card read-only and structuring under way", async () => {
    const structure = deferred<Response>()
    const fetchMock = stubApi({
      "POST /api/arguments": () => json({ id: 9 }, 201),
      "GET /api/arguments/:id": () => json({ id: 9, title: "Rough thought", text: "Rough thought about coffee", claims: [] }),
      "POST /api/arguments/:id/structure": () => structure.promise.then(() => json({ claims: [], stage: { cached: false, calledAt: "2026-12-09T09:30:00.000Z" } })),
      "GET /api/bookmarks": () => json(BOOKMARK_ROWS),
      "GET /api/session": () => json({ status: "ok" }),
      "GET /api/arguments": () => json([]),
    })
    window.location.hash = "#/arguments/new"
    render(
      <TooltipProvider>
        <App />
      </TooltipProvider>,
    )
    await screen.findByRole("textbox")
    typeAndSubmit("Rough thought about coffee")

    await waitFor(() => expect(window.location.hash).toBe("#/arguments/9?structure=1"))
    const created = fetchMock.mock.calls.find(([url]) => String(url) === "/api/arguments")!
    expect(JSON.parse(String((created[1] as RequestInit).body))).toEqual({ text: "Rough thought about coffee" })

    const card = await waitFor(() => {
      const el = document.querySelector('[data-slot="source-argument-card"]')
      expect(el).not.toBeNull()
      return el as HTMLElement
    })
    const claims = screen.getByRole("region", { name: "Claims" })
    expect(within(claims).getByText("Structuring…")).toBeTruthy()
    expect(within(card).getByText("Structuring argument…")).toBeTruthy()
    expect(screen.queryByRole("textbox")).toBeNull()
    structure.resolve(new Response(null))
  })

  it("ignores a second Enter while the POST is in flight, so one argument is created", async () => {
    const create = deferred<Response>()
    const fetchMock = stubApi({
      "POST /api/arguments": () => create.promise,
      "GET /api/bookmarks": () => json(BOOKMARK_ROWS),
      "GET /api/session": () => json({ status: "ok" }),
    })
    render(<NewArgumentPage />)
    const box = screen.getByRole("textbox")
    fireEvent.change(box, { target: { value: "Coffee helps" } })
    fireEvent.keyDown(box, { key: "Enter" })
    fireEvent.keyDown(box, { key: "Enter" })
    const posts = fetchMock.mock.calls.filter(([url, init]) => String(url) === "/api/arguments" && (init as RequestInit)?.method === "POST")
    expect(posts).toHaveLength(1)
    expect(box.matches(":disabled")).toBe(true)
    create.resolve(json({ id: 3 }, 201))
  })
})
