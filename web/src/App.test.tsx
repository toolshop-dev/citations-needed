import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { ARGUMENT_ROWS, BOOKMARK_ROWS } from "@/test/api-fixtures"
import { json, stubApi, type Routes } from "@/test/fake-api"
import { vi } from "vitest"

const baseRoutes: Routes = {
  "GET /api/bookmarks": () => json(BOOKMARK_ROWS),
  "GET /api/arguments": () => json(ARGUMENT_ROWS),
  "GET /api/arguments/:id": () =>
    json({ id: 7, title: "Coffee improves focus", text: "Coffee improves focus.", claims: [] }),
}

function renderAt(hash: string, routes: Routes = baseRoutes) {
  window.location.hash = hash
  stubApi(routes)
  return render(
    <TooltipProvider>
      <App />
    </TooltipProvider>,
  )
}

beforeEach(() => {
  window.location.hash = ""
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.location.hash = ""
})

describe("criterion 8: routes, header and bookmark count", () => {
  it("#/arguments renders the arguments list and marks Arguments as current", async () => {
    renderAt("#/arguments")
    expect(await screen.findByRole("heading", { name: "Arguments" })).toBeTruthy()
    expect(screen.getByRole("link", { name: "Arguments" }).getAttribute("aria-current")).toBe("page")
    expect(screen.getByRole("link", { name: /Bookmarks/ }).getAttribute("aria-current")).toBeNull()
  })

  it("#/arguments/new renders the New argument screen", async () => {
    renderAt("#/arguments/new")
    expect(await screen.findByRole("heading", { name: "New argument" })).toBeTruthy()
    expect(screen.getByRole("textbox")).toBeTruthy()
  })

  it("#/arguments/:id renders the argument view with its Claims section, and no title above the split", async () => {
    renderAt("#/arguments/7")
    expect(await screen.findByRole("region", { name: "Claims" })).toBeTruthy()
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull()
  })

  it("#/bookmarks renders the bookmarks screen and marks Bookmarks as current", async () => {
    renderAt("#/bookmarks")
    expect(await screen.findByRole("heading", { name: "Bookmarks" })).toBeTruthy()
    expect(screen.getByRole("link", { name: /Bookmarks/ }).getAttribute("aria-current")).toBe("page")
  })

  it("shows the bookmark count from GET /api/bookmarks in the header", async () => {
    renderAt("#/arguments")
    await waitFor(() => expect(screen.getByRole("link", { name: /Bookmarks/ }).textContent).toContain("2"))
  })

  it("keeps the design system page at #/design", async () => {
    renderAt("#/design")
    expect(await screen.findByText(/design/i, { selector: "h1, h2, h3, p" })).toBeTruthy()
  })
})

describe("AC10: settings and bookmark detail routes", () => {
  it("#/settings renders the settings page", async () => {
    const stage = { model: "anthropic:claude-haiku-5-5", effort: "low" }
    renderAt("#/settings", { ...baseRoutes, "GET /api/settings": () => json({ stages: { structure: stage, plan: stage, select: stage }, models: ["anthropic:claude-haiku-5-5"] }) })
    expect(await screen.findByRole("heading", { name: "Model settings" })).toBeTruthy()
  })

  it("#/bookmarks/:id opens that bookmark's detail", async () => {
    renderAt("#/bookmarks/2")
    expect(await screen.findByRole("article")).toBeTruthy()
    expect(screen.getByRole("link", { name: "Caffeine and attention" })).toBeTruthy()
  })
})

// jsdom has no layout; this stub answers the max-width and min-width queries the app asks for.
function setViewport(width: number) {
  window.matchMedia = ((query: string) => {
    const max = /max-width:\s*(\d+)px/.exec(query)
    const min = /min-width:\s*(\d+)px/.exec(query)
    const matches = max ? width <= Number(max[1]) : min ? width >= Number(min[1]) : false
    return {
      matches,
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

describe("AC16: header at desktop and phone widths", () => {
  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia
  })

  it("shows the three destinations in the header at desktop width, with the current one marked", async () => {
    setViewport(1024)
    renderAt("#/bookmarks")
    const nav = await screen.findByRole("navigation", { name: "Main" })
    expect(within(nav).getAllByRole("link").map((l) => l.textContent?.replace(/\d+$/, "").trim())).toEqual(["Arguments", "Bookmarks", "Settings"])
    expect(within(nav).getByRole("link", { name: /Bookmarks/ }).getAttribute("aria-current")).toBe("page")
    expect(screen.queryByRole("button", { name: "Menu" })).toBeNull()
  })

  it("shows a Menu with the three items at phone width, with Settings marked on #/settings", async () => {
    setViewport(390)
    const stage = { model: "anthropic:claude-haiku-5-5", effort: "low" }
    renderAt("#/settings", { ...baseRoutes, "GET /api/settings": () => json({ stages: { structure: stage, plan: stage, select: stage }, models: ["anthropic:claude-haiku-5-5"] }) })
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull()
    fireEvent.click(await screen.findByRole("button", { name: "Menu" }))
    const items = await screen.findAllByRole("menuitem")
    // Issue 95: the current item carries a check mark and Bookmarks carries its count in the text.
    expect(items.map((i) => i.textContent)).toEqual(["Arguments", expect.stringMatching(/^Bookmarks  ·  \d+$/), "Settings  ✓"])
    expect(items.map((i) => i.getAttribute("aria-current"))).toEqual([null, null, "page"])
  })
})

describe("sign-in page at /login", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/")
  })

  it("the pathname /login renders the sign-in form with no app header, whatever the hash", async () => {
    window.history.replaceState(null, "", "/login")
    stubApi(baseRoutes)
    render(
      <TooltipProvider>
        <App />
      </TooltipProvider>,
    )
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeTruthy()
    expect(screen.getByLabelText("Email")).toBeTruthy()
    expect(screen.queryByRole("link", { name: "Arguments" })).toBeNull()
  })
})

describe("malformed hashes", () => {
  it("renders the not-found screen, not a throw, for a bad percent escape", async () => {
    renderAt("#/arguments/%E0%A4%A")
    expect(await screen.findByText("This page does not exist.")).toBeTruthy()
  })
})

describe("AC5 and AC17: sign-out and the signed-out screen", () => {
  it("#/signed-out renders the Signed out screen without the app header", async () => {
    renderAt("#/signed-out")
    expect(await screen.findByRole("heading", { name: "Signed out" })).toBeTruthy()
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Account menu" })).toBeNull()
  })

  it("Sign out posts to /logout, then lands on the Signed out screen", async () => {
    const routes: Routes = {
      ...baseRoutes,
      "POST /logout": () => ({ type: "opaqueredirect", ok: false, status: 0 }) as unknown as Response,
    }
    renderAt("#/arguments", routes)
    const fetchMock = vi.mocked(fetch)
    await screen.findByRole("heading", { name: "Arguments" })
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }))
    fireEvent.click(await screen.findByRole("menuitem", { name: /Sign out/ }))

    expect(await screen.findByRole("heading", { name: "Signed out" })).toBeTruthy()
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toContain("/logout")
    expect(window.location.hash).toBe("#/signed-out")
  })

  it("when sign-out fails, the user stays where they are and no Signed out screen appears", async () => {
    const routes: Routes = {
      ...baseRoutes,
      "POST /logout": () => {
        throw new TypeError("Failed to fetch")
      },
    }
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    renderAt("#/arguments", routes)
    await screen.findByRole("heading", { name: "Arguments" })
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }))
    fireEvent.click(await screen.findByRole("menuitem", { name: /Sign out/ }))

    await vi.waitFor(() => expect(screen.queryByRole("menu")).toBeNull())
    expect(window.location.hash).toBe("#/arguments")
    expect(screen.queryByRole("heading", { name: "Signed out" })).toBeNull()
    spy.mockRestore()
  })

  it("when POST /logout answers HTTP 500, the user stays on #/arguments and no Signed out screen appears", async () => {
    const routes: Routes = {
      ...baseRoutes,
      "POST /logout": () => new Response("server error", { status: 500 }),
    }
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    renderAt("#/arguments", routes)
    await screen.findByRole("heading", { name: "Arguments" })
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }))
    fireEvent.click(await screen.findByRole("menuitem", { name: /Sign out/ }))

    await vi.waitFor(() => expect(vi.mocked(fetch).mock.calls.map((c) => String(c[0]))).toContain("/logout"))
    await vi.waitFor(() => expect(screen.queryByRole("menu")).toBeNull())
    expect(window.location.hash).toBe("#/arguments")
    expect(screen.queryByRole("heading", { name: "Signed out" })).toBeNull()
    spy.mockRestore()
  })

  it("Model settings in the account menu goes to #/settings", async () => {
    renderAt("#/arguments")
    await screen.findByRole("heading", { name: "Arguments" })
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }))
    fireEvent.click(await screen.findByRole("menuitem", { name: /Model settings/ }))
    await vi.waitFor(() => expect(window.location.hash).toBe("#/settings"))
  })
})

describe("criterion H: the login page has no app header", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/")
  })

  it("#/login renders the sign-in form and no app navigation", async () => {
    renderAt("#/login")
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeTruthy()
    expect(screen.queryByRole("link", { name: "Arguments" })).toBeNull()
    expect(screen.queryByRole("navigation")).toBeNull()
  })

  it("a bare /login (the server's shell, no hash) renders the sign-in form", async () => {
    window.history.replaceState(null, "", "/login")
    stubApi(baseRoutes)
    render(
      <TooltipProvider>
        <App />
      </TooltipProvider>,
    )
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeTruthy()
  })

  it("/login with a hash after sign-in renders the app at the same path", async () => {
    window.history.replaceState(null, "", "/login")
    renderAt("#/settings")
    expect(await screen.findByRole("navigation")).toBeTruthy()
    expect(screen.queryByRole("heading", { name: "Sign in" })).toBeNull()
  })
})
