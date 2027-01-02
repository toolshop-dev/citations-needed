import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, within } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { SubmitButton } from "@/components/design/submit-button"
import { BOOKMARK_ROWS } from "@/test/api-fixtures"
import { json, stubApi } from "@/test/fake-api"
import { AllArgumentsPage } from "@/pages/AllArgumentsPage"

// Pen: Argument · Structuring (Xu31M), Argument · no claims (hueZW), Argument · error (yeH2y),
// New Argument · draft (JVztI) and New Argument · Validation (IU9fD). The pinned values are the pen's.

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.location.hash = ""
})

const classTokens = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)
const TEXT = "Coffee improves focus. Caffeine blocks adenosine."

// The structuring panel is in the claims column, under the Claims heading. The source card holds only the argument text.
describe("pen: structuring panel in the claims column", () => {
  const renderStructuring = () => {
    window.location.hash = "#/arguments/7?structure=1"
    stubApi({
      "GET /api/bookmarks": () => json(BOOKMARK_ROWS),
      "GET /api/session": () => json({ status: "ok" }),
      "GET /api/arguments/:id": () => json({ id: 7, title: "Coffee", text: TEXT, claims: [] }),
      "POST /api/arguments/:id/structure": () => new Promise(() => {}),
    })
    render(
      <TooltipProvider>
        <App />
      </TooltipProvider>,
    )
  }
  const panelIn = async () => within(await screen.findByRole("region", { name: "Claims" })).findByRole("status")

  it("renders the panel as role=status inside the Claims region with the heading and the curly-apostrophe copy", async () => {
    renderStructuring()
    const panel = await panelIn()
    expect(within(panel).getByText("Structuring argument…")).toBeTruthy()
    expect(within(panel).getByText("Your text is read-only for now. Claims will appear below when they’re ready.")).toBeTruthy()
  })

  it("the panel sits under the Claims heading, and the source card holds no status region", async () => {
    renderStructuring()
    const panel = await panelIn()
    const heading = screen.getByRole("heading", { level: 2, name: "Claims" })
    expect(heading.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const card = document.querySelector<HTMLElement>('[data-slot="source-argument-card"]')!
    expect(card.querySelector('[role="status"]')).toBeNull()
    expect(card.textContent).not.toContain("Structuring argument…")
  })

  it("the panel uses the pen's wash, rule, radius, padding and gap tokens", async () => {
    renderStructuring()
    const tokens = classTokens(await panelIn())
    expect(tokens).toEqual(
      expect.arrayContaining(["rounded-[5px]", "border", "border-parchment-progress-rule", "bg-parchment-active-wash", "px-3", "py-[11px]", "gap-[5px]"]),
    )
  })

  it("the status row has a 16px spinning loader icon in parchment-accent, hidden from assistive tech, beside the heading", async () => {
    renderStructuring()
    const panel = await panelIn()
    const heading = within(panel).getByText("Structuring argument…")
    const row = heading.parentElement!
    expect(classTokens(row)).toEqual(expect.arrayContaining(["flex", "items-center", "gap-2"]))
    const icon = row.querySelector("svg")!
    expect(icon).toBeTruthy()
    expect(icon.getAttribute("aria-hidden")).toBe("true")
    expect(classTokens(icon)).toEqual(expect.arrayContaining(["text-parchment-accent", "animate-spin", "size-4"]))
  })

  it("the heading is 14px bold accent and the copy is 13px progress ink with 1.42 leading", async () => {
    renderStructuring()
    const panel = await panelIn()
    const heading = within(panel).getByText("Structuring argument…")
    expect(classTokens(heading)).toEqual(expect.arrayContaining(["text-[14px]", "font-bold", "text-parchment-accent"]))
    const copy = within(panel).getByText(/Your text is read-only/)
    expect(classTokens(copy)).toEqual(expect.arrayContaining(["text-[13px]", "text-parchment-progress-ink", "leading-[1.42]"]))
  })

  it("shows a Structuring… line in 14px muted ink under the Claims heading, outside the status region", async () => {
    renderStructuring()
    const region = await screen.findByRole("region", { name: "Claims" })
    const line = within(region).getByText("Structuring…")
    expect(line.tagName).toBe("P")
    expect(line.getAttribute("role")).toBeNull()
    expect(classTokens(line)).toEqual(expect.arrayContaining(["text-[14px]", "text-parchment-muted-ink"]))
    const heading = screen.getByRole("heading", { level: 2, name: "Claims" })
    expect(heading.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  // Issue 204: the progress box comes first in the claims column, then the Structuring… line.
  it("puts the progress box before the Structuring… line", async () => {
    renderStructuring()
    const panel = await panelIn()
    const line = within(await screen.findByRole("region", { name: "Claims" })).getByText("Structuring…")
    expect(panel.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("has no footer Structuring… span any more", async () => {
    renderStructuring()
    await panelIn()
    const spans = Array.from(document.querySelectorAll("span")).filter((s) => s.textContent === "Structuring…")
    expect(spans).toHaveLength(0)
  })
})

// Issue 204. Phone: the structuring progress box is inside the source card, and the claims area holds only the Claims heading
// and the Structuring… line (Argument · Structuring · Phone, Pubpl).
describe("issue 204: phone structuring progress sits in the source card", () => {
  const renderPhoneStructuring = () => {
    window.matchMedia = ((query: string) => ({
      matches: /max-width:\s*767px/.test(query),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia
    window.location.hash = "#/arguments/7?structure=1"
    stubApi({
      "GET /api/bookmarks": () => json(BOOKMARK_ROWS),
      "GET /api/session": () => json({ status: "ok" }),
      "GET /api/arguments/:id": () => json({ id: 7, title: "Coffee", text: TEXT, claims: [] }),
      "POST /api/arguments/:id/structure": () => new Promise(() => {}),
    })
    render(
      <TooltipProvider>
        <App />
      </TooltipProvider>,
    )
  }
  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia
  })

  it("puts the progress box inside the source card", async () => {
    renderPhoneStructuring()
    await screen.findByRole("region", { name: "Claims" })
    const card = document.querySelector<HTMLElement>('[data-slot="source-argument-card"]')!
    expect(within(card).getByRole("status")).toBeTruthy()
    expect(within(card).getByText("Structuring argument…")).toBeTruthy()
    expect(within(card).getByText(/Your text is read-only/)).toBeTruthy()
  })

  it("keeps the progress box out of the claims area, which holds the Claims heading and the Structuring… line", async () => {
    renderPhoneStructuring()
    const claims = await screen.findByRole("region", { name: "Claims" })
    expect(within(claims).queryByRole("status")).toBeNull()
    expect(within(claims).queryByText("Structuring argument…")).toBeNull()
    const line = within(claims).getByText("Structuring…")
    expect(line.tagName).toBe("P")
    expect(screen.getByRole("heading", { level: 2, name: "Claims" }).compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe("pen: submit button states", () => {
  it("disabled: count-wash fill that beats the disabled opacity, and a pending-ink arrow", () => {
    render(<SubmitButton disabled />)
    const button = screen.getByRole("button", { name: "Structure argument" })
    expect(classTokens(button)).toEqual(expect.arrayContaining(["disabled:bg-parchment-count-wash", "disabled:opacity-100"]))
    const icon = button.querySelector("svg")!
    expect(classTokens(icon)).toContain("text-parchment-pending-ink")
    expect(classTokens(icon)).not.toContain("text-parchment-sheet")
  })

  it("enabled: the arrow is sheet ink and the button has no pending ink", () => {
    render(<SubmitButton />)
    const button = screen.getByRole("button", { name: "Structure argument" })
    const icon = button.querySelector("svg")!
    expect(classTokens(icon)).toContain("text-parchment-sheet")
    expect(classTokens(icon)).not.toContain("text-parchment-pending-ink")
  })
})

describe("pen: structure error and no-claims messages are 14px", () => {
  it("the no-claims line is 14px muted ink", async () => {
    window.location.hash = "#/arguments/7?structure=1"
    const ARG = { id: 7, title: "Coffee", text: TEXT, claims: [] }
    stubApi({
      "GET /api/bookmarks": () => json(BOOKMARK_ROWS),
      "GET /api/session": () => json({ status: "ok" }),
      "GET /api/arguments/:id": () => json(ARG),
      "POST /api/arguments/:id/structure": () => json({ claims: [], stage: { cached: false, calledAt: "2026-12-09T09:30:00.000Z" } }),
    })
    render(
      <TooltipProvider>
        <App />
      </TooltipProvider>,
    )
    const region = await screen.findByRole("region", { name: "Claims" })
    const line = await within(region).findByText("No claims were found. Try adding more detail to the argument.")
    expect(classTokens(line)).toEqual(expect.arrayContaining(["text-[14px]", "text-parchment-muted-ink"]))
    expect(classTokens(line)).not.toContain("text-[13px]")
  })

  it("the structure-error message is 14px destructive ink", async () => {
    window.location.hash = "#/arguments/7"
    stubApi({
      "GET /api/bookmarks": () => json(BOOKMARK_ROWS),
      "GET /api/session": () => json({ status: "ok" }),
      "GET /api/arguments/:id": () => json({ id: 7, title: "Coffee", text: TEXT, claims: [] }),
    })
    render(
      <TooltipProvider>
        <App />
      </TooltipProvider>,
    )
    const region = await screen.findByRole("region", { name: "Claims" })
    const message = await within(region).findByText("Could not structure this argument. Your text is still here.")
    expect(classTokens(message)).toEqual(expect.arrayContaining(["text-[14px]", "text-parchment-destructive-ink"]))
    expect(classTokens(message)).not.toContain("text-[13px]")
  })
})

// Pen: the list screen (s7AAOs, XfrS4) has its own masthead, label, rows and states. The home keeps its own states.
const listRows = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: 200 + i,
    title: `List argument ${i + 1}`,
    claimCount: 1,
    flaggedCount: 0,
    bookmarkCount: 0,
    updatedAt: "2026-12-08T10:00:00.000Z",
  }))

describe("pen: list masthead, breadcrumbs and title", () => {
  it("the breadcrumb reads Arguments (link to #/arguments) then All arguments, with a muted 12px separator", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<AllArgumentsPage />)
    const nav = screen.getByRole("navigation", { name: "Breadcrumb" })
    const crumb = within(nav).getByRole("link", { name: "Arguments" })
    expect(crumb.getAttribute("href")).toBe("#/arguments")
    expect(classTokens(crumb)).toEqual(expect.arrayContaining(["text-[12px]", "font-medium", "text-parchment-accent"]))
    const current = within(nav).getByText("All arguments")
    expect(classTokens(current)).toEqual(expect.arrayContaining(["text-[12px]", "font-semibold", "text-parchment-ink"]))
    const separator = nav.querySelector("svg")!
    expect(classTokens(separator)).toEqual(expect.arrayContaining(["size-3", "text-parchment-muted-ink"]))
    expect(screen.queryByRole("link", { name: "← Arguments" })).toBeNull()
  })

  it("the title is All arguments, Source Serif 4 at 30px on phone and 38px from md, weight 500", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<AllArgumentsPage />)
    const h1 = await screen.findByRole("heading", { level: 1, name: "All arguments" })
    expect(classTokens(h1)).toEqual(expect.arrayContaining(["font-heading", "text-[30px]", "md:text-[38px]", "font-medium", "text-parchment-ink", "leading-[1.08]"]))
    expect(classTokens(h1)).not.toContain("md:text-[48px]")
  })

  it("the masthead has the pen's padding and a bottom-only 1px parchment rule", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<AllArgumentsPage />)
    await screen.findByText(EMPTY_LIST)
    // The inner block carries the padding and the bottom rule; the masthead header spans the full width.
    const inset = screen.getByRole("heading", { level: 1, name: "All arguments" }).parentElement!
    expect(classTokens(inset)).toEqual(
      expect.arrayContaining(["border-b", "border-parchment-rule", "px-5", "py-3", "md:px-10", "md:pt-5", "md:pb-[18px]"]),
    )
    expect(classTokens(inset)).not.toContain("border")
    expect(classTokens(inset.parentElement!)).not.toContain("border-b")
  })

  it("has no context line: the pen hides it on All arguments (s7AAOs, XfrS4)", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<AllArgumentsPage />)
    await screen.findByText(EMPTY_LIST)
    expect(screen.queryByText("Revisit saved works and the claims they’re linked to.")).toBeNull()
    expect(document.querySelector('[data-slot="masthead"] p')).toBeNull()
  })

  it("there is no WORKSPACE eyebrow and no New argument button on the list", async () => {
    stubApi({ "GET /api/arguments": () => json(listRows(1)) })
    render(<AllArgumentsPage />)
    await screen.findByText("List argument 1")
    expect(screen.queryByText("WORKSPACE")).toBeNull()
    expect(screen.queryByRole("button", { name: /New argument/ })).toBeNull()
    expect(screen.queryByRole("link", { name: /New argument/ })).toBeNull()
  })
})

const EMPTY_LIST = "Start with a claim or a rough draft. Your arguments will appear here after you submit them."

describe("pen: list empty, error and loading states", () => {
  it("empty: a heading, a 14px muted guidance line and a Start an argument link, not a button", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<AllArgumentsPage />)
    const line = await screen.findByText(EMPTY_LIST)
    expect(classTokens(line)).toEqual(expect.arrayContaining(["text-[14px]", "text-parchment-muted-ink"]))
    expect(screen.getByRole("heading", { name: "No arguments yet" })).toBeTruthy()
    expect(screen.queryAllByRole("button")).toHaveLength(0)
    expect(screen.getByRole("link", { name: "Start an argument" })).toBeTruthy()
  })

  it("error: a 14px destructive line, then Try again as a 14px semibold accent text action, not an outline button", async () => {
    stubApi({ "GET /api/arguments": () => json({}, 500) })
    render(<AllArgumentsPage />)
    const line = await screen.findByText("Could not load your arguments.")
    expect(classTokens(line)).toEqual(expect.arrayContaining(["text-sm", "text-parchment-destructive-ink"]))
    const action = screen.getByRole("button", { name: "Try again" })
    expect(classTokens(action)).toEqual(expect.arrayContaining(["text-sm", "font-semibold", "text-parchment-accent"]))
    expect(classTokens(action)).not.toContain("border")
  })

  it("loading: three skeleton rows, each 5px vertical padding, two bars (370px, 206px) and a 1px rule", () => {
    stubApi({ "GET /api/arguments": () => new Promise<Response>(() => {}) })
    const { container } = render(<AllArgumentsPage />)
    const busy = container.querySelector('[aria-busy="true"]')!
    expect(busy.children).toHaveLength(3)
    // The loading rows are 12 px apart, as the list's rows are (pen GcCW2: the content column's gap).
    expect(classTokens(busy)).toContain("gap-3")
    for (const row of Array.from(busy.children)) {
      expect(classTokens(row)).toContain("py-[5px]")
      const bars = row.querySelectorAll(".h-3")
      expect(bars).toHaveLength(2)
      expect(classTokens(bars[0])).toEqual(expect.arrayContaining(["w-[370px]", "h-3", "rounded-[3px]", "bg-parchment-skeleton"]))
      expect(classTokens(bars[1])).toEqual(expect.arrayContaining(["w-[206px]", "h-3", "rounded-[3px]", "bg-parchment-skeleton"]))
      expect(classTokens(row.querySelector(".h-px")!)).toContain("bg-parchment-rule")
    }
  })
})

describe("pen: list rows are separated by a 1px rule with 12px above and below", () => {
  it("the list is a gap-3 column; each row sits in an li with 12px below it and a bottom rule, including the last", async () => {
    stubApi({ "GET /api/arguments": () => json(listRows(2)) })
    const { container } = render(<AllArgumentsPage />)
    await screen.findByText("List argument 2")
    const list = container.querySelector("ul")!
    expect(classTokens(list)).toContain("gap-3")
    const items = Array.from(list.querySelectorAll(":scope > li"))
    expect(items).toHaveLength(2)
    for (const item of items) {
      expect(classTokens(item)).toEqual(expect.arrayContaining(["pb-3", "border-b", "border-parchment-rule"]))
      const row = item.querySelector('[data-slot="argument-list-row"]')!
      expect(classTokens(row)).not.toContain("bg-card")
    }
  })

  it("the list content column uses the pen's padding and 12px gap", async () => {
    stubApi({ "GET /api/arguments": () => json(listRows(1)) })
    render(<AllArgumentsPage />)
    const label = await screen.findByText("List argument 1")
    const content = label.closest('[data-slot="list-content"]')!
    expect(classTokens(content)).toEqual(expect.arrayContaining(["px-5", "pt-4", "pb-7", "md:px-10", "md:pb-9", "gap-3"]))
  })
})
