import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { ArgumentsPage } from "@/pages/ArgumentsPage"
import { AllArgumentsPage } from "@/pages/AllArgumentsPage"
import { ARGUMENT_ROWS, BOOKMARK_ROWS } from "@/test/api-fixtures"
import { deferred, json, stubApi } from "@/test/fake-api"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  delete (window as { matchMedia?: unknown }).matchMedia
  window.location.hash = ""
  window.scrollY = 0
})

const EMPTY = "Start with a claim or a rough draft. Your arguments will appear here after you submit them."
const HOME_EMPTY = "Submit your first argument above, and it’ll appear here."
const ROW = ARGUMENT_ROWS[0]
const rowsOf = (n: number) => Array.from({ length: n }, (_, i) => ({ ...ROW, id: 100 + i, title: `Argument ${i + 1}` }))
const PLACEHOLDER = "Write your argument…"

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

const postCalls = (fetchMock: ReturnType<typeof stubApi>) =>
  fetchMock.mock.calls.filter(([url, init]) => String(url) === "/api/arguments" && (init as RequestInit)?.method === "POST")

function typeAndSubmit(text: string) {
  const box = screen.getByRole("textbox")
  fireEvent.change(box, { target: { value: text } })
  fireEvent.keyDown(box, { key: "Enter" })
}

describe("criterion 1: the Arguments home", () => {
  it("shows the heading, guidance and composer, then Recent arguments with the list beneath the composer", async () => {
    stubApi({ "GET /api/arguments": () => json(ARGUMENT_ROWS) })
    render(<ArgumentsPage />)
    const heading = screen.getByRole("heading", { level: 1, name: "Make your case." })
    const box = screen.getByPlaceholderText(PLACEHOLDER)
    const recent = screen.getByRole("heading", { level: 2, name: "Recent arguments" })
    expect(heading.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(box.compareDocumentPosition(recent) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const row = (await screen.findByText(ROW.title)).closest("a")!
    expect(recent.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("shows the first three recent arguments, and no more", async () => {
    stubApi({ "GET /api/arguments": () => json(rowsOf(4)) })
    render(<ArgumentsPage />)
    await screen.findByText("Argument 3")
    expect(screen.queryByText("Argument 4")).toBeNull()
  })

  it("has no link to the new argument form on the home", async () => {
    stubApi({ "GET /api/arguments": () => json(ARGUMENT_ROWS) })
    const { container } = render(<ArgumentsPage />)
    await screen.findByText(ROW.title)
    expect(screen.queryByRole("link", { name: "New argument" })).toBeNull()
    expect(container.querySelector('a[href="#/arguments/new"]')).toBeNull()
  })
})

// #157: the home uses the shared masthead. It carries the breadcrumbs, the title and the strapline; the strapline is no
// longer under the input, and the input is named and described by it.
const STRAPLINE = "Paste or describe an argument. Rough is fine."
const masthead = () => document.querySelector<HTMLElement>('[data-slot="masthead"]')!
const tokens = (el: Element | null | undefined) => (el?.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)

describe("#157: the home masthead", () => {
  it("renders one shared masthead with breadcrumbs Workspace then Arguments, the title and the strapline inside it", () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<ArgumentsPage />)
    expect(document.querySelectorAll('[data-slot="masthead"]')).toHaveLength(1)
    const nav = masthead().querySelector<HTMLElement>('nav[aria-label="Breadcrumb"]')!
    expect(nav).not.toBeNull()
    expect(within(nav).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Workspace", "Arguments"])
    expect(nav.querySelector('[aria-current="page"]')?.textContent).toBe("Arguments")
    expect(masthead().querySelector("h1")?.textContent).toBe("Make your case.")
    expect(masthead().contains(screen.getByText(STRAPLINE))).toBe(true)
  })

  it("the strapline is not under the input; the input is named Your argument and described by the strapline", () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<ArgumentsPage />)
    const box = screen.getByRole("textbox", { name: "Your argument" })
    const strapline = screen.getByText(STRAPLINE)
    expect(masthead().contains(strapline)).toBe(true)
    expect(strapline.id).not.toBe("")
    expect(box.getAttribute("aria-describedby")?.split(" ")).toContain(strapline.id)
  })

  it("the title is 30px on phone and 38px from md, and not 48px", () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<ArgumentsPage />)
    const title = screen.getByRole("heading", { level: 1, name: "Make your case." })
    expect(title.className).toContain("text-[30px]")
    expect(title.className).toContain("md:text-[38px]")
    expect(title.className).not.toContain("md:text-[48px]")
  })

  it("the masthead spacing and inset match the pen, and the breadcrumb and strapline sizes", () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<ArgumentsPage />)
    const inner = masthead().querySelector("h1")!.parentElement
    expect(tokens(inner)).toEqual(expect.arrayContaining(["px-5", "md:px-[max(40px,calc((100%-760px)/2))]", "py-3", "md:pt-5", "md:pb-[18px]"]))
    expect(tokens(masthead().querySelector("nav[aria-label=\"Breadcrumb\"] ol"))).toContain("text-[12px]")
    const strapline = screen.getByText(STRAPLINE)
    expect(tokens(strapline)).toEqual(expect.arrayContaining(["text-[13px]", "md:text-[14px]", "text-parchment-muted-ink"]))
  })

  // The masthead is sticky within its containing block, so that block must hold the page content, not the masthead alone.
  it("the masthead's parent holds the composer too, and has more than one child", () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<ArgumentsPage />)
    const parent = masthead().parentElement!
    expect(parent.querySelector('[data-slot="argument-composer"]')).not.toBeNull()
    expect(parent.children.length).toBeGreaterThan(1)
  })

  it("collapses on scroll into the one shared masthead, with one heading", () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<ArgumentsPage />)
    window.scrollY = 240
    fireEvent.scroll(window)
    expect(tokens(masthead())).toContain("h-14")
    expect(document.querySelectorAll('[data-slot="masthead"]')).toHaveLength(1)
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1)
  })
})

describe("criterion 2: a draft in the composer", () => {
  it("keeps the typed text, and the submit button sits inside the composer actions", () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<ArgumentsPage />)
    const box = screen.getByPlaceholderText(PLACEHOLDER) as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: "Coffee helps focus" } })
    expect(box.value).toBe("Coffee helps focus")
    const submit = screen.getByRole("button", { name: "Structure argument" })
    expect(submit.closest('[data-slot="composer-actions"]')).not.toBeNull()
  })
})

describe("criterion 3: an empty submit", () => {
  for (const width of [390, 1440]) {
    it(`shows Write something first. at ${width} px, and posts nothing`, () => {
      setViewport(width)
      const fetchMock = stubApi({ "GET /api/arguments": () => json([]) })
      render(<ArgumentsPage />)
      fireEvent.keyDown(screen.getByPlaceholderText(PLACEHOLDER), { key: "Enter" })
      expect(screen.getByText("Write something first.")).toBeTruthy()
      expect(postCalls(fetchMock)).toHaveLength(0)
    })
  }
})

describe("criterion 4: View all arguments", () => {
  it("links to the list screen at #/arguments/all", async () => {
    stubApi({ "GET /api/arguments": () => json(ARGUMENT_ROWS) })
    render(<ArgumentsPage />)
    const link = await screen.findByRole("link", { name: "View all arguments" })
    expect(link.getAttribute("href")).toBe("#/arguments/all")
  })

  it("the list screen shows every argument, with its counts", async () => {
    stubApi({ "GET /api/arguments": () => json(rowsOf(4)) })
    render(<AllArgumentsPage />)
    const row = (await screen.findByText("Argument 4")).closest("a")!
    expect(row.getAttribute("href")).toBe("#/arguments/103")
    expect(screen.getAllByRole("link").filter((a) => a.getAttribute("href")?.startsWith("#/arguments/1"))).toHaveLength(4)
  })

  it("the list screen empty state shows its message and a link, and no button", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<AllArgumentsPage />)
    await screen.findByText(EMPTY)
    expect(screen.queryAllByRole("button").length).toBe(0)
    expect(screen.getByRole("link", { name: "Start an argument" })).toBeTruthy()
  })

  it("the list screen empty state guidance is 14px and its title is 27px, 30px from md", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<AllArgumentsPage />)
    const guidance = await screen.findByText(EMPTY)
    expect(guidance.className).toContain("text-[14px]")
    const title = screen.getByRole("heading", { name: "No arguments yet" })
    expect(title.className).toContain("text-[27px]")
    expect(title.className).toContain("md:text-[30px]")
  })

  it("the list screen shows placeholder rows with aria-busy while loading", () => {
    stubApi({ "GET /api/arguments": () => new Promise<Response>(() => {}) })
    const { container } = render(<AllArgumentsPage />)
    const busy = container.querySelector('[aria-busy="true"]')
    expect(busy).not.toBeNull()
    expect(busy!.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThanOrEqual(3)
  })

  it("the list screen shows an error line with Try again, and Try again loads the list again", async () => {
    const attempt = deferred<Response>()
    let calls = 0
    stubApi({
      "GET /api/arguments": () => {
        calls += 1
        return calls === 1 ? json({ error: "internal error" }, 500) : attempt.promise.then(() => json(ARGUMENT_ROWS))
      },
    })
    render(<AllArgumentsPage />)
    const message = await screen.findByText("Could not load your arguments.")
    expect(message.className).toContain("text-sm")
    expect(message.className).not.toContain("text-[13px]")
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    await waitFor(() => expect(calls).toBe(2))
    attempt.resolve(json(ARGUMENT_ROWS))
    expect(await screen.findByText(ROW.title)).toBeTruthy()
  })

  it("the list screen shows the error line on 401 rather than an empty list", async () => {
    stubApi({ "GET /api/arguments": () => json({}, 401) })
    render(<AllArgumentsPage />)
    expect(await screen.findByText("Could not load your arguments.")).toBeTruthy()
    expect(screen.queryByText(EMPTY)).toBeNull()
  })

  it("the home shows the same error line with Try again on a failed load", async () => {
    stubApi({ "GET /api/arguments": () => json({}, 500) })
    render(<ArgumentsPage />)
    expect(await screen.findByText("Could not load your arguments.")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy()
  })

  it("the list screen breadcrumb links Arguments to #/arguments", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<AllArgumentsPage />)
    await screen.findByText(EMPTY)
    expect(screen.getByRole("link", { name: "Arguments" }).getAttribute("href")).toBe("#/arguments")
    expect(screen.queryByRole("link", { name: "← Arguments" })).toBeNull()
  })
})

// A8: the home has its own empty state, with its guidance only (pen F0fcCu, ybRpQ); the error keeps its outline Retry button.
describe("A8: the home keeps its empty and error states", () => {
  it("the home empty state shows its guidance, with no action and no Try again", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<ArgumentsPage />)
    const message = await screen.findByText(HOME_EMPTY)
    expect(message.className).toContain("text-[14px]")
    expect(screen.queryByRole("button", { name: "Start an argument" })).toBeNull()
    expect(screen.queryByRole("link", { name: "View all arguments" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull()
  })

  it("the home error keeps the outline Retry button", async () => {
    stubApi({ "GET /api/arguments": () => json({}, 500) })
    render(<ArgumentsPage />)
    await screen.findByText("Could not load your arguments.")
    expect(screen.getByRole("button", { name: "Try again" }).className).toContain("border")
  })
})

// Pen AwZsr and k5udzz: "Recent arguments" is 500 weight with a 1px rule under its header; the "View all arguments" link
// is 13px (12px on phone), 600 weight, accent, with a 14px arrow, and 44px tall.
describe("the home's recent header matches the pen", () => {
  it("draws a 1px parchment rule under the heading's row, before the rows", async () => {
    stubApi({ "GET /api/arguments": () => json(ARGUMENT_ROWS) })
    render(<ArgumentsPage />)
    const heading = screen.getByRole("heading", { level: 2, name: "Recent arguments" })
    const rule = heading.parentElement!.nextElementSibling as HTMLElement
    expect(tokens(rule)).toEqual(expect.arrayContaining(["h-px", "bg-parchment-rule"]))
    await screen.findByText(ROW.title)
  })

  it("the heading is 500 weight", () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<ArgumentsPage />)
    const heading = screen.getByRole("heading", { level: 2, name: "Recent arguments" })
    expect(tokens(heading)).toContain("font-medium")
  })

  it("the View all arguments link is 12px on phone and 13px from md, 600 weight, 44px tall, with an arrow", async () => {
    stubApi({ "GET /api/arguments": () => json(ARGUMENT_ROWS) })
    render(<ArgumentsPage />)
    const link = await screen.findByRole("link", { name: "View all arguments" })
    expect(tokens(link)).toEqual(expect.arrayContaining(["text-[12px]", "md:text-[13px]", "font-semibold", "text-parchment-accent", "h-11"]))
    expect(link.querySelector("svg")).not.toBeNull()
    expect(tokens(link.querySelector("svg"))).toEqual(expect.arrayContaining(["size-3.5"]))
  })

  it("the empty home's header holds the heading only, with no View all arguments link", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<ArgumentsPage />)
    const heading = await screen.findByRole("heading", { level: 2, name: "Recent arguments" })
    expect(heading.parentElement!.querySelector("a")).toBeNull()
  })
})

describe("criterion 6: the header and home carry no New argument action", () => {
  it("at #/arguments/new the header has no New argument link", async () => {
    stubApi({
      "GET /api/session": () => json({ status: "ok" }),
      "GET /api/bookmarks": () => json(BOOKMARK_ROWS),
      "GET /api/arguments": () => json(ARGUMENT_ROWS),
    })
    window.location.hash = "#/arguments/new"
    render(
      <TooltipProvider>
        <App />
      </TooltipProvider>,
    )
    await screen.findByRole("heading", { level: 1, name: "Make your case." })
    expect(screen.queryByRole("link", { name: /New argument/ })).toBeNull()
    expect(document.querySelector('a[href="#/arguments/new"]')).toBeNull()
  })
})

describe("criterion 10: submitting a new argument", () => {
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
    window.location.hash = "#/arguments"
    render(
      <TooltipProvider>
        <App />
      </TooltipProvider>,
    )
    await screen.findByRole("textbox")
    typeAndSubmit("Rough thought about coffee")

    await waitFor(() => expect(window.location.hash).toBe("#/arguments/9?structure=1"))
    const created = postCalls(fetchMock)[0]
    expect(JSON.parse(String((created[1] as RequestInit).body))).toEqual({ text: "Rough thought about coffee" })

    const card = await waitFor(() => {
      const el = document.querySelector('[data-slot="source-argument-card"]')
      expect(el).not.toBeNull()
      return el as HTMLElement
    })
    const claims = screen.getByRole("region", { name: "Claims" })
    expect(within(claims).getByText("Structuring argument…")).toBeTruthy()
    expect(within(card).queryByRole("status")).toBeNull()
    expect(screen.queryByRole("textbox")).toBeNull()
    structure.resolve(new Response(null))
  })

  it("shows the save error line when the POST fails, and keeps the draft", async () => {
    stubApi({
      "POST /api/arguments": () => json({ error: "internal error" }, 500),
      "GET /api/arguments": () => json([]),
    })
    render(<ArgumentsPage />)
    typeAndSubmit("Coffee helps")
    expect(await screen.findByRole("alert")).toBeTruthy()
    expect(screen.getByText("Could not save the argument. Try again.")).toBeTruthy()
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("Coffee helps")
  })

  it("ignores a second Enter while the POST is in flight, so one argument is created", async () => {
    const create = deferred<Response>()
    const fetchMock = stubApi({
      "POST /api/arguments": () => create.promise,
      "GET /api/arguments": () => json([]),
    })
    render(<ArgumentsPage />)
    const box = screen.getByRole("textbox")
    fireEvent.change(box, { target: { value: "Coffee helps" } })
    fireEvent.keyDown(box, { key: "Enter" })
    fireEvent.keyDown(box, { key: "Enter" })
    expect(postCalls(fetchMock)).toHaveLength(1)
    expect(box.matches(":disabled")).toBe(true)
    create.resolve(json({ id: 3 }, 201))
  })
})

// The home's recent rows and the list screen's rows are the same flush row, wrapped the same way.
describe("the home and the list screen render the same row markup", () => {
  it("each home row's li and a match the list screen's, and the row is flush", async () => {
    const data = rowsOf(3)
    stubApi({ "GET /api/arguments": () => json(data) })
    const home = render(<ArgumentsPage />)
    await screen.findByText("Argument 3")
    const homeRows = data.map((r) => {
      const a = screen.getByText(r.title).closest("a")!
      return { li: a.parentElement!.outerHTML, a: a.outerHTML, slot: a.querySelector('[data-slot="argument-list-row"]') }
    })
    home.unmount()

    stubApi({ "GET /api/arguments": () => json(data) })
    render(<AllArgumentsPage />)
    await screen.findByText("Argument 3")
    data.forEach((r, i) => {
      const a = screen.getByText(r.title).closest("a")!
      expect(homeRows[i].li).toBe(a.parentElement!.outerHTML)
      expect(homeRows[i].a).toBe(a.outerHTML)
      expect(homeRows[i].slot).not.toBeNull()
      expect(a.querySelector('[data-slot="argument-list-row"]')!.className).not.toContain("bg-card")
    })
  })
})
