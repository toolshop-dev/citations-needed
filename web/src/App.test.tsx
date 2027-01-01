import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { listArguments } from "@/lib/api"
import { ARGUMENT_ROWS, BOOKMARK_ROWS } from "@/test/api-fixtures"
import { deferred, json, stubApi, type Routes } from "@/test/fake-api"
import { vi } from "vitest"

const baseRoutes: Routes = {
  "GET /api/session": () => json({ status: "ok" }),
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
  it("the Arguments home sits on the paper tint (pen $parchment-paper), not the white sheet", async () => {
    renderAt("#/arguments")
    await screen.findByRole("heading", { name: "Make your case." })
    const shell = document.querySelector(".min-h-dvh")!
    expect(shell.classList.contains("bg-parchment-paper")).toBe(true)
    expect(shell.classList.contains("bg-parchment-sheet")).toBe(false)
  })

  it("the Arguments home column is a fixed 760 px track on desktop, centred (pen AwZsr)", async () => {
    renderAt("#/arguments")
    await screen.findByRole("heading", { name: "Make your case." })
    const section = screen.getByRole("textbox", { name: "Your argument" }).closest("section")!
    expect(section.className).toContain("md:w-[760px]")
    expect(section.className).toContain("md:mx-auto")
    expect(section.className).not.toContain("md:w-full")
  })

  it("#/arguments renders the arguments list and marks Arguments as current", async () => {
    renderAt("#/arguments")
    expect(await screen.findByRole("heading", { name: "Make your case." })).toBeTruthy()
    expect(screen.getByRole("link", { name: "Arguments" }).getAttribute("aria-current")).toBe("page")
    expect(screen.getByRole("link", { name: /Bookmarks/ }).getAttribute("aria-current")).toBeNull()
  })

  it.each(["#/new-argument", "#/arguments/new"])("%s redirects to #/arguments, the Arguments home", async (hash) => {
    renderAt(hash)
    await waitFor(() => expect(window.location.hash).toBe("#/arguments"))
    expect(await screen.findByRole("heading", { level: 1, name: "Make your case." })).toBeTruthy()
  })

  it.each(["#/new-argument", "#/arguments/new"])("%s replaces the old entry, so Back does not return to it", async (hash) => {
    const before = window.history.length
    renderAt(hash)
    await screen.findByRole("heading", { level: 1, name: "Make your case." })
    // renderAt adds one entry for the old hash. The redirect must replace that entry, not add a second one.
    expect(window.history.length).toBe(before + 1)
    expect(window.location.hash).toBe("#/arguments")
  })

  it("at #/arguments/new the header has no New argument link", async () => {
    renderAt("#/arguments/new")
    await screen.findByRole("heading", { level: 1, name: "Make your case." })
    expect(screen.queryByRole("link", { name: /New argument/ })).toBeNull()
  })

  it("#/arguments/all renders the list screen, not the home", async () => {
    renderAt("#/arguments/all")
    expect(await screen.findByRole("heading", { level: 1, name: "All arguments" })).toBeTruthy()
    expect(screen.queryByRole("heading", { name: "Make your case." })).toBeNull()
  })

  it("#/arguments/:id renders the argument view with its Claims section and the page masthead above the split", async () => {
    renderAt("#/arguments/7")
    expect(await screen.findByRole("region", { name: "Claims" })).toBeTruthy()
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy()
    expect(within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByRole("link", { name: "Arguments" }).getAttribute("href")).toBe("#/arguments")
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

  it("at desktop width (768px) renders the sidebar with its two destinations, the current one marked, and no header", async () => {
    setViewport(768)
    renderAt("#/bookmarks")
    const sidebar = await screen.findByRole("complementary")
    const nav = within(sidebar).getByRole("navigation", { name: "Main" })
    expect(within(nav).getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["#/arguments", "#/bookmarks"])
    expect(within(nav).getByRole("link", { name: /Bookmarks/ }).getAttribute("aria-current")).toBe("page")
    // The page masthead is a header inside its section, which is not the app's banner.
    expect(screen.queryAllByRole("banner").filter((el) => !el.closest("section"))).toHaveLength(0)
    expect(screen.queryByRole("button", { name: "Menu" })).toBeNull()
  })

  it("at phone width (767px) renders the header and no sidebar", async () => {
    setViewport(767)
    renderAt("#/arguments")
    await screen.findByRole("heading", { name: "Make your case." })
    // The page masthead is a header inside its section; only the app header is the app's banner.
    expect(screen.queryAllByRole("banner").filter((el) => !el.closest("section"))).toHaveLength(1)
    expect(screen.queryByRole("complementary")).toBeNull()
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull()
  })

  it("at phone width shows a Menu with the two destinations, and no Settings on #/settings", async () => {
    setViewport(390)
    const stage = { model: "anthropic:claude-haiku-5-5", effort: "low" }
    renderAt("#/settings", { ...baseRoutes, "GET /api/settings": () => json({ stages: { structure: stage, plan: stage, select: stage }, models: ["anthropic:claude-haiku-5-5"] }) })
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull()
    fireEvent.click(await screen.findByRole("button", { name: "Menu" }))
    const items = await screen.findAllByRole("menuitem")
    // Issue 95: Bookmarks carries its count in the text. Settings is not a destination (issue 116).
    expect(items.map((i) => i.textContent)).toEqual(["Arguments", expect.stringMatching(/^Bookmarks  ·  \d+$/)])
    expect(items.map((i) => i.getAttribute("aria-current"))).toEqual([null, null])
    expect(screen.queryByRole("link", { name: "Settings" })).toBeNull()
  })
})

describe("issue 116: the sidebar's current destination follows the route", () => {
  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia
  })

  it("marks Arguments on #/arguments and Bookmarks on #/bookmarks with the selected wash", async () => {
    setViewport(1024)
    renderAt("#/arguments")
    const sidebar = await screen.findByRole("complementary")
    const arguments_ = within(sidebar).getByRole("link", { name: "Arguments" })
    expect(arguments_.getAttribute("aria-current")).toBe("page")
    expect(arguments_.className).toContain("bg-parchment-selected-wash")
    cleanup()
    renderAt("#/bookmarks")
    const bookmarks = within(await screen.findByRole("complementary")).getByRole("link", { name: /Bookmarks/ })
    expect(bookmarks.getAttribute("aria-current")).toBe("page")
    expect(bookmarks.className).toContain("bg-parchment-selected-wash")
  })

  it("marks no destination on #/settings, and Settings is not in the sidebar", async () => {
    setViewport(1024)
    const stage = { model: "anthropic:claude-haiku-5-5", effort: "low" }
    renderAt("#/settings", { ...baseRoutes, "GET /api/settings": () => json({ stages: { structure: stage, plan: stage, select: stage }, models: ["anthropic:claude-haiku-5-5"] }) })
    expect(await screen.findByRole("heading", { name: "Model settings" })).toBeTruthy()
    const sidebar = screen.getByRole("complementary")
    for (const link of within(sidebar).getAllByRole("link")) expect(link.getAttribute("aria-current")).toBeNull()
    expect(within(sidebar).queryByRole("link", { name: "Settings" })).toBeNull()
  })
})

describe("issue 116: focus across a layout switch", () => {
  // A viewport that can change while mounted: the app's media query listeners are called on each resize.
  let width = 1024
  const listeners = new Set<() => void>()

  beforeEach(() => {
    width = 1024
    window.matchMedia = ((query: string) => {
      const max = /max-width:\s*(\d+)px/.exec(query)
      const min = /min-width:\s*(\d+)px/.exec(query)
      return {
        get matches() {
          return max ? width <= Number(max[1]) : min ? width >= Number(min[1]) : false
        },
        media: query,
        onchange: null,
        addEventListener: (_: string, listener: () => void) => listeners.add(listener),
        removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }
    }) as unknown as typeof window.matchMedia
  })

  afterEach(() => {
    listeners.clear()
    delete (window as { matchMedia?: unknown }).matchMedia
  })

  function resizeTo(next: number) {
    width = next
    act(() => listeners.forEach((listener) => listener()))
  }

  it("moves focus from the sidebar toggle to the phone Menu when the layout switches to phone", async () => {
    renderAt("#/arguments")
    const toggle = await screen.findByRole("button", { name: "Collapse sidebar" })
    act(() => toggle.focus())
    resizeTo(390)
    expect(await screen.findByRole("button", { name: "Menu" })).toBeTruthy()
    expect(document.activeElement).not.toBe(document.body)
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Menu")
  })

  it("moves focus from the phone Menu to the sidebar toggle when the layout switches to desktop", async () => {
    renderAt("#/arguments")
    resizeTo(390)
    const menu = await screen.findByRole("button", { name: "Menu" })
    act(() => menu.focus())
    resizeTo(1024)
    expect(await screen.findByRole("button", { name: "Collapse sidebar" })).toBeTruthy()
    expect(document.activeElement).not.toBe(document.body)
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Collapse sidebar")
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
    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeTruthy()
    expect(screen.getByText("There is nothing at this address.")).toBeTruthy()
    expect(screen.getByRole("link", { name: "Back to Citations Needed" }).getAttribute("href")).toBe("#/arguments")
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
    await screen.findByRole("heading", { name: "Make your case." })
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
    await screen.findByRole("heading", { name: "Make your case." })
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
    await screen.findByRole("heading", { name: "Make your case." })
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
    await screen.findByRole("heading", { name: "Make your case." })
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }))
    fireEvent.click(await screen.findByRole("menuitem", { name: /Model settings/ }))
    await vi.waitFor(() => expect(window.location.hash).toBe("#/settings"))
  })
})

const SESSION_OK = { "GET /api/session": () => json({ status: "ok" }) }
const SESSION_OUT = { "GET /api/session": () => new Response("", { status: 401 }) }
const SESSION_DOWN = { "GET /api/session": () => new Response("", { status: 503 }) }

describe("issue 75: the signed-out, session-expired and account screens", () => {
  it("#/session-expired renders the Signed out heading with the session-expired intro and no app header", async () => {
    renderAt("#/session-expired", { ...baseRoutes, ...SESSION_OUT })
    expect(await screen.findByRole("heading", { name: "Signed out" })).toBeTruthy()
    expect(screen.getByText("Your session has expired. Sign in again to continue.")).toBeTruthy()
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull()
  })

  it("#/account-unavailable renders the Account not available heading and message, with no button or link", async () => {
    renderAt("#/account-unavailable", { ...baseRoutes, ...SESSION_OUT })
    expect(await screen.findByRole("heading", { name: "Account not available" })).toBeTruthy()
    expect(screen.getByText("This account can’t use Citations Needed.")).toBeTruthy()
    expect(screen.queryByRole("button")).toBeNull()
    expect(screen.queryByRole("link")).toBeNull()
  })
})

describe("issue 75: the route guard", () => {
  it("sends a signed-out user from #/arguments to #/login", async () => {
    renderAt("#/arguments", { ...baseRoutes, ...SESSION_OUT })
    await vi.waitFor(() => expect(window.location.hash).toBe("#/login"))
  })

  it("sends a user whose check is unavailable from #/arguments to #/service-unavailable", async () => {
    renderAt("#/arguments", { ...baseRoutes, ...SESSION_DOWN })
    await vi.waitFor(() => expect(window.location.hash).toBe("#/service-unavailable"))
    expect(await screen.findByRole("heading", { name: "Service unavailable" })).toBeTruthy()
  })

  it("sends a signed-in user from #/login to #/arguments", async () => {
    renderAt("#/login", { ...baseRoutes, ...SESSION_OK })
    await vi.waitFor(() => expect(window.location.hash).toBe("#/arguments"))
    expect(await screen.findByRole("heading", { name: "Make your case." })).toBeTruthy()
  })

  it("lands on Arguments for a visit with no hash after a 200 check", async () => {
    renderAt("", { ...baseRoutes, ...SESSION_OK })
    expect(await screen.findByRole("heading", { name: "Make your case." })).toBeTruthy()
  })

  it("renders no page content for a protected route while the check is in flight", async () => {
    const check = deferred<Response>()
    renderAt("#/arguments", { ...baseRoutes, "GET /api/session": () => check.promise })
    await new Promise((r) => setTimeout(r, 0))
    expect(screen.queryByRole("heading", { name: "Make your case." })).toBeNull()
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull()
    check.resolve(json({ status: "ok" }))
    expect(await screen.findByRole("heading", { name: "Make your case." })).toBeTruthy()
  })

  it("Try again on #/service-unavailable re-runs the check, and a 200 answer navigates to #/arguments", async () => {
    let calls = 0
    renderAt("#/service-unavailable", {
      ...baseRoutes,
      "GET /api/session": () => {
        calls += 1
        return calls === 1 ? new Response("", { status: 503 }) : json({ status: "ok" })
      },
    })
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }))
    await vi.waitFor(() => expect(window.location.hash).toBe("#/arguments"))
    expect(calls).toBe(2)
  })
})

describe("issue 75: a 401 from an app call while signed in", () => {
  it("sends the user to #/session-expired", async () => {
    renderAt("#/arguments", {
      ...baseRoutes,
      ...SESSION_OK,
      "GET /api/arguments": () => new Response("", { status: 401 }),
    })
    vi.spyOn(console, "error").mockImplementation(() => {})
    await vi.waitFor(() => expect(window.location.hash).toBe("#/session-expired"))
  })
})

const settle = () => new Promise((r) => setTimeout(r, 20))

describe("issue 75: the session after sign-out or expiry", () => {
  it("after sign-out, Sign in again reaches #/login and the guard does not bounce it", async () => {
    renderAt("#/arguments", {
      ...baseRoutes,
      ...SESSION_OK,
      "POST /logout": () => ({ type: "opaqueredirect", ok: false, status: 0 }) as unknown as Response,
    })
    await screen.findByRole("heading", { name: "Make your case." })
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }))
    fireEvent.click(await screen.findByRole("menuitem", { name: /Sign out/ }))
    expect(await screen.findByRole("heading", { name: "Signed out" })).toBeTruthy()

    window.location.hash = "#/login"
    await settle()
    expect(window.location.hash).toBe("#/login")
  })

  it("after a 401 on Arguments, Sign in again reaches #/login and the guard does not bounce it", async () => {
    renderAt("#/arguments", {
      ...baseRoutes,
      ...SESSION_OK,
      "GET /api/arguments": () => new Response("", { status: 401 }),
    })
    vi.spyOn(console, "error").mockImplementation(() => {})
    await vi.waitFor(() => expect(window.location.hash).toBe("#/session-expired"))
    expect(await screen.findByRole("heading", { name: "Signed out" })).toBeTruthy()

    window.location.hash = "#/login"
    await settle()
    expect(window.location.hash).toBe("#/login")
  })

  it("after sign-out, a 401 from an app call leaves the user on #/signed-out", async () => {
    let expired = false
    renderAt("#/arguments", {
      ...baseRoutes,
      ...SESSION_OK,
      "GET /api/arguments": () => (expired ? new Response("", { status: 401 }) : json(ARGUMENT_ROWS)),
      "POST /logout": () => ({ type: "opaqueredirect", ok: false, status: 0 }) as unknown as Response,
    })
    vi.spyOn(console, "error").mockImplementation(() => {})
    await screen.findByRole("heading", { name: "Make your case." })
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }))
    fireEvent.click(await screen.findByRole("menuitem", { name: /Sign out/ }))
    expect(await screen.findByRole("heading", { name: "Signed out" })).toBeTruthy()

    expired = true
    await listArguments().catch(() => {})
    await settle()
    expect(window.location.hash).toBe("#/signed-out")
  })
})

describe("criterion H: the login page has no app header", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/")
  })

  it("#/login renders the sign-in form and no app navigation", async () => {
    renderAt("#/login", { ...baseRoutes, ...SESSION_OUT })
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

describe("issue 75: a successful sign-in lands on Arguments", () => {
  const SIGN_IN_OK = { "POST /api/sign-in": () => json({ status: "ok" }) }

  function fillAndSubmit() {
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "name@example.com" } })
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct-horse" } })
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }))
  }

  it("from a signed-out load of #/login, a 200 sign-in re-checks the session and lands on Arguments", async () => {
    let checks = 0
    renderAt("#/login", {
      ...baseRoutes,
      ...SIGN_IN_OK,
      "GET /api/session": () => {
        checks += 1
        return checks === 1 ? new Response("", { status: 401 }) : json({ status: "ok" })
      },
    })
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeTruthy()
    fillAndSubmit()
    expect(await screen.findByRole("heading", { name: "Make your case." })).toBeTruthy()
    expect(window.location.hash).toBe("#/arguments")
    expect(checks).toBe(2)
  })

  it("after sign-out, Sign in again then a 200 sign-in lands on Arguments and is not bounced back", async () => {
    renderAt("#/arguments", {
      ...baseRoutes,
      "GET /api/session": () => json({ status: "ok" }),
      "POST /logout": () => ({ type: "opaqueredirect", ok: false, status: 0 }) as unknown as Response,
      "POST /api/sign-in": () => json({ status: "ok" }),
      "GET /api/arguments": () => json(ARGUMENT_ROWS),
    })
    await screen.findByRole("heading", { name: "Make your case." })
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }))
    fireEvent.click(await screen.findByRole("menuitem", { name: /Sign out/ }))
    expect(await screen.findByRole("heading", { name: "Signed out" })).toBeTruthy()

    fireEvent.click(screen.getByRole("link", { name: "Sign in again" }))
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeTruthy()
    fillAndSubmit()
    expect(await screen.findByRole("heading", { name: "Make your case." })).toBeTruthy()
    await settle()
    expect(window.location.hash).toBe("#/arguments")
  })
  it("after a 200 sign-in, the hash never visits #/login on the way to Arguments", async () => {
    let checks = 0
    renderAt("#/login", {
      ...baseRoutes,
      ...SIGN_IN_OK,
      "GET /api/session": () => {
        checks += 1
        return checks === 1 ? new Response("", { status: 401 }) : json({ status: "ok" })
      },
    })
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeTruthy()
    const visited: string[] = []
    const record = () => visited.push(window.location.hash)
    window.addEventListener("hashchange", record)
    try {
      fillAndSubmit()
      expect(await screen.findByRole("heading", { name: "Make your case." })).toBeTruthy()
      await settle()
      expect(visited).not.toContain("#/login")
      expect(window.location.hash).toBe("#/arguments")
    } finally {
      window.removeEventListener("hashchange", record)
    }
  })

  it("when the re-check after a 200 sign-in answers 401, the user stays on #/login with an alert", async () => {
    let checks = 0
    renderAt("#/login", {
      ...baseRoutes,
      ...SIGN_IN_OK,
      "GET /api/session": () => {
        checks += 1
        return new Response("", { status: 401 })
      },
    })
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeTruthy()
    fillAndSubmit()
    expect(await screen.findByRole("alert")).toBeTruthy()
    expect(screen.getByRole("alert").textContent).toBe("Could not sign in. Check your connection and try again.")
    await settle()
    expect(window.location.hash).toBe("#/login")
    expect(checks).toBeGreaterThanOrEqual(2)
  })
  it("when the re-check after a 200 sign-in answers 503, Try again re-checks and can recover", async () => {
    const answers = [401, 503, 200]
    renderAt("#/login", {
      ...baseRoutes,
      ...SIGN_IN_OK,
      "GET /api/session": () => new Response("", { status: answers.shift() ?? 200 }),
    })
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeTruthy()
    fillAndSubmit()
    expect(await screen.findByRole("heading", { name: "Service unavailable" })).toBeTruthy()
    expect(window.location.hash).toBe("#/service-unavailable")

    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(await screen.findByRole("heading", { name: "Make your case." })).toBeTruthy()
    expect(window.location.hash).toBe("#/arguments")
  })
  it("when two Try again checks are in flight, an older answer that lands last does not overwrite the newer one", async () => {
    let calls = 0
    const older = deferred<Response>()
    const newer = deferred<Response>()
    renderAt("#/service-unavailable", {
      ...baseRoutes,
      "GET /api/session": () => {
        calls += 1
        if (calls === 1) return new Response("", { status: 503 })
        return calls === 2 ? older.promise : newer.promise
      },
    })
    expect(await screen.findByRole("heading", { name: "Service unavailable" })).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    await vi.waitFor(() => expect(calls).toBe(3))

    newer.resolve(json({ status: "ok" }))
    expect(await screen.findByRole("heading", { name: "Make your case." })).toBeTruthy()
    older.resolve(new Response("", { status: 503 }))
    await settle()
    expect(window.location.hash).toBe("#/arguments")
    expect(screen.getByRole("heading", { name: "Make your case." })).toBeTruthy()
  })
})
