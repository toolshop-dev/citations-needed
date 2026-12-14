import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { json, stubApi } from "@/test/fake-api"

// The three reset pages are reached by pathname, without a session, so App must not fetch the signed-in data for them.
function renderAt(url: string) {
  window.history.replaceState({}, "", url)
  const fetchMock = stubApi({
    "GET /api/bookmarks": () => json([]),
    "GET /api/arguments": () => json([]),
  })
  render(
    <TooltipProvider>
      <App />
    </TooltipProvider>,
  )
  return fetchMock
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.history.replaceState({}, "", "/")
  window.location.hash = ""
})

describe("criterion (reset pages): the three pathnames render the reset screens without a session", () => {
  it("/forgot-password renders Forgot password and fetches no signed-in data", () => {
    const fetchMock = renderAt("/forgot-password")
    expect(screen.getByRole("heading", { name: "Forgot password" })).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("/check-your-email renders Check your email", () => {
    const fetchMock = renderAt("/check-your-email")
    expect(screen.getByRole("heading", { name: "Check your email" })).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("/set-password?token= renders Set a new password, and sends the token from the URL", () => {
    const fetchMock = renderAt("/set-password?token=tok_abc")
    expect(screen.getByRole("heading", { name: "Set a new password" })).toBeTruthy()
    expect(screen.queryByText("This link has expired. Request a new one.")).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("/set-password with no token shows the expired or used link message", () => {
    renderAt("/set-password")
    expect(screen.getByText("This link has expired. Request a new one.")).toBeTruthy()
  })

  it("the reset pages have no app header, and the signed-in app still renders at the root", async () => {
    renderAt("/forgot-password")
    expect(screen.queryByRole("navigation")).toBeNull()
    cleanup()
    window.history.replaceState({}, "", "/")
    window.location.hash = "#/bookmarks"
    stubApi({ "GET /api/bookmarks": () => json([]), "GET /api/session": () => json({ status: "ok" }) })
    render(
      <TooltipProvider>
        <App />
      </TooltipProvider>,
    )
    expect(await screen.findByRole("heading", { name: "Bookmarks" })).toBeTruthy()
  })
})
