import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, within } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { SubmitButton } from "@/components/design/submit-button"
import { BOOKMARK_ROWS } from "@/test/api-fixtures"
import { json, stubApi } from "@/test/fake-api"
import { NewArgumentPage } from "@/pages/NewArgumentPage"

// Pen: Argument · Structuring (Xu31M), Argument · no claims (hueZW), Argument · error (yeH2y),
// New Argument · draft (JVztI) and New Argument · Validation (IU9fD). The pinned values are the pen's.

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.location.hash = ""
})

const classTokens = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)
const TEXT = "Coffee improves focus. Caffeine blocks adenosine."

const statusPanel = (container: HTMLElement) => within(container).getByRole("status")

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

  it("has no footer Structuring… span any more", async () => {
    renderStructuring()
    await panelIn()
    const spans = Array.from(document.querySelectorAll("span")).filter((s) => s.textContent === "Structuring…")
    expect(spans).toHaveLength(0)
  })
})

describe("pen: New Argument back link", () => {
  it("is a 13px semibold accent link with 7px vertical padding to #/arguments, above the heading", () => {
    const { container } = render(<NewArgumentPage />)
    const link = screen.getByRole("link", { name: "← Arguments" })
    expect(link.textContent).toBe("←  Arguments")
    expect(link.getAttribute("href")).toBe("#/arguments")
    expect(classTokens(link)).toEqual(expect.arrayContaining(["self-start", "py-[7px]", "text-[13px]", "font-semibold", "text-parchment-accent"]))
    const heading = screen.getByRole("heading", { level: 1, name: "New argument" })
    expect(link.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(container.contains(link)).toBe(true)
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
