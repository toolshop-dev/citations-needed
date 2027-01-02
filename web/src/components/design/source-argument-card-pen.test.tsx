import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { SourceArgumentCard } from "@/components/design/source-argument-card"

// Pen: Argument Workspace · Source and claims (HSSc8). The source column is a sheet with no border; its toolbar is 28 px
// high with a 1 px bottom rule and a 10 px label; the argument text is Inter 16 in ink, shown in full with no toggle.
// In the source overlay (UhWnC) the toolbar carries only the SOURCE ARGUMENT label: no reveal or collapse icon.

afterEach(() => cleanup())

const TEXT = "Cities should charge drivers to enter their busiest districts."
const classTokens = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)

const card = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-slot="source-argument-card"]') as HTMLElement

// Issue 204. Desktop: the argument text is at most 536 px wide (the pen's Source argument text, vhcyt). Phone: the card has
// the pen's rule border, 6 px radius and 18 px padding (Argument card, OJo6r and vl6zX).
describe("issue 204: desktop text width and the phone card", () => {
  it("caps the desktop argument text at 536 px", () => {
    const { container } = render(<SourceArgumentCard text={TEXT} />)
    const body = card(container).querySelector("p") as HTMLElement
    expect(classTokens(body)).toContain("max-w-[536px]")
  })

  it("gives the phone card a rule border, 6 px radius and 18 px padding, and leaves the text uncapped", () => {
    const { container } = render(<SourceArgumentCard text={TEXT} presentation="dialog" />)
    const tokens = classTokens(card(container))
    expect(tokens).toEqual(expect.arrayContaining(["rounded-[6px]", "border", "border-parchment-rule", "p-[18px]"]))
    expect(classTokens(card(container).querySelector("p") as HTMLElement)).not.toContain("max-w-[536px]")
  })

  it("spaces the phone card 11 px apart, as the pen does, and shows a footer inside the card after the text", () => {
    const { container } = render(<SourceArgumentCard text={TEXT} presentation="dialog" footer={<p>Footer node</p>} />)
    expect(classTokens(card(container))).toContain("gap-[11px]")
    const footer = screen.getByText("Footer node")
    expect(card(container).contains(footer)).toBe(true)
    expect(screen.getByText(TEXT).compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe("pen: source argument card (HSSc8 source column)", () => {
  it("has no box of its own: no border, no radius, no padding and no fill (the column carries the sheet)", () => {
    const { container } = render(<SourceArgumentCard text={TEXT} />)
    const tokens = classTokens(card(container))
    expect(tokens).not.toContain("bg-parchment-sheet")
    expect(tokens).not.toContain("border")
    expect(tokens.some((t) => t.startsWith("rounded"))).toBe(false)
    expect(tokens.some((t) => t.startsWith("p-"))).toBe(false)
  })

  it("has a 28 px toolbar with a 1 px bottom rule and a 10 px accent label", () => {
    render(<SourceArgumentCard text={TEXT} />)
    const label = screen.getByText("SOURCE ARGUMENT")
    const toolbar = label.parentElement as HTMLElement
    expect(classTokens(toolbar)).toEqual(expect.arrayContaining(["h-7", "border-b", "border-parchment-rule"]))
    expect(label.className).toContain("text-[10px]")
    expect(label.className).toContain("text-parchment-accent")
  })

  it("sets the argument text in Inter 16 in ink, in full", () => {
    render(<SourceArgumentCard text={TEXT} />)
    const body = screen.getByText(TEXT)
    expect(body.className).toContain("font-sans")
    expect(body.className).toContain("text-[16px]")
    expect(body.className).toContain("text-parchment-ink")
    expect(body.className).not.toContain("line-clamp")
  })

  it("has no show-more or show-less control", () => {
    render(<SourceArgumentCard text={TEXT} />)
    expect(screen.queryByRole("button", { name: /Show full argument|Show less/ })).toBeNull()
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("renders no reveal or sidebar-collapse control, with or without onReveal: the toolbar carries only the label", () => {
    const reveal = vi.fn()
    const { container } = render(<SourceArgumentCard text={TEXT} {...{ onReveal: reveal }} />)
    expect(screen.queryByRole("button", { name: "Show the full source argument" })).toBeNull()
    expect(screen.queryByRole("button")).toBeNull()
    const toolbar = screen.getByText("SOURCE ARGUMENT").parentElement as HTMLElement
    expect(toolbar.children).toHaveLength(1)
    expect(container.querySelector("svg")).toBeNull()
    expect(reveal).not.toHaveBeenCalled()
  })

  it("takes no structuring prop: passing one renders no status region in the card", () => {
    render(<SourceArgumentCard text={TEXT} {...{ structuring: true }} />)
    expect(screen.queryByRole("status")).toBeNull()
  })
})

// Issue 118. Desktop (inline) keeps the 28 px toolbar with the 10 px label at 1.1 px tracking. Phone (dialog) has no
// toolbar rule, an 11 px label at 1.35 px tracking, and the text clamped to 7 lines with a show-full toggle.
describe("issue 118: desktop (inline) label and text", () => {
  it("sets the 10 px label at weight 700 with 1.1 px tracking", () => {
    render(<SourceArgumentCard text={TEXT} />)
    const label = screen.getByText("SOURCE ARGUMENT")
    expect(label.className).toContain("font-bold")
    expect(label.className).toContain("text-[10px]")
    expect(label.className).toContain("tracking-[1.1px]")
    expect(label.className).not.toContain("tracking-wide")
  })

  it("sets the text at a 1.46 line height, shown in full", () => {
    render(<SourceArgumentCard text={TEXT} />)
    const body = screen.getByText(TEXT)
    expect(body.className).toContain("leading-[1.46]")
    expect(body.className).not.toContain("line-clamp")
  })
})

describe("issue 118: phone (dialog) label and toolbar", () => {
  it("sets the 11 px label at weight 700 with 1.35 px tracking in the accent colour", () => {
    render(<SourceArgumentCard text={TEXT} presentation="dialog" />)
    const label = screen.getByText("SOURCE ARGUMENT")
    expect(label.className).toContain("font-bold")
    expect(label.className).toContain("text-[11px]")
    expect(label.className).toContain("tracking-[1.35px]")
    expect(label.className).toContain("text-parchment-accent")
  })

  it("has no toolbar rule: the label row carries no bottom border and no 28 px height", () => {
    render(<SourceArgumentCard text={TEXT} presentation="dialog" />)
    const toolbar = screen.getByText("SOURCE ARGUMENT").parentElement as HTMLElement
    expect(classTokens(toolbar)).not.toContain("border-b")
    expect(classTokens(toolbar)).not.toContain("h-7")
  })
})

describe("issue 118: phone (dialog) text and toggle", () => {
  it("sets the text at 16 px Inter in ink with a 1.46 line height, clamped to 7 lines while collapsed", () => {
    render(<SourceArgumentCard text={TEXT} presentation="dialog" />)
    const body = screen.getByText(TEXT)
    expect(body.className).toContain("font-sans")
    expect(body.className).toContain("text-[16px]")
    expect(body.className).toContain("leading-[1.46]")
    expect(body.className).toContain("text-parchment-ink")
    expect(body.className).toContain("line-clamp-7")
  })

  it("reads the collapsed toggle as ⌄  Show full argument at 13 px semibold accent, below the text", () => {
    render(<SourceArgumentCard text={TEXT} presentation="dialog" />)
    const toggle = screen.getByRole("button", { name: /Show full argument/ })
    expect(toggle.textContent).toBe("⌄  Show full argument")
    expect(toggle.getAttribute("aria-expanded")).toBe("false")
    expect(classTokens(toggle)).toEqual(expect.arrayContaining(["text-[13px]", "font-semibold", "text-parchment-accent", "self-start", "py-[5px]"]))
    expect(toggle.compareDocumentPosition(screen.getByText(TEXT)) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
  })

  it("shows the full text on activation as ⌃  Hide full argument, and clamps again on the next activation", () => {
    render(<SourceArgumentCard text={TEXT} presentation="dialog" />)
    fireEvent.click(screen.getByRole("button", { name: /Show full argument/ }))
    const hide = screen.getByRole("button", { name: /Hide full argument/ })
    expect(hide.textContent).toBe("⌃  Hide full argument")
    expect(hide.getAttribute("aria-expanded")).toBe("true")
    expect(screen.getByText(TEXT).className).not.toContain("line-clamp")
    fireEvent.click(hide)
    expect(screen.getByRole("button", { name: /Show full argument/ })).toBeTruthy()
    expect(screen.getByText(TEXT).className).toContain("line-clamp-7")
  })
})
