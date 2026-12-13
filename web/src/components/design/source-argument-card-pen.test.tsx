import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { SourceArgumentCard } from "@/components/design/source-argument-card"

// Pen: Argument card y0tc5 (component vl6zX "Source argument card"; instances match in A4jsw5, AgZew and the
// structuring frames). Padding 18, gap 11, fill $parchment-sheet, stroke $parchment-rule 1 px. The toggle AzmIi
// reads "⌄  Show full argument" (U+2304, two spaces), 13 px, 600, $parchment-accent.

afterEach(() => cleanup())

const TEXT = "Cities should charge drivers to enter their busiest districts."
const classTokens = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)

const card = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-slot="source-argument-card"]') as HTMLElement

describe("pen: source argument card (y0tc5)", () => {
  it("pads 18 px and sets a gap of 11 px", () => {
    const { container } = render(<SourceArgumentCard text={TEXT} />)
    const tokens = classTokens(card(container))
    expect(tokens).toEqual(expect.arrayContaining(["p-[18px]", "gap-[11px]"]))
    expect(tokens).not.toContain("p-4")
    expect(tokens).not.toContain("gap-2")
  })

  it("fills with $parchment-sheet, not the card token", () => {
    const { container } = render(<SourceArgumentCard text={TEXT} />)
    const tokens = classTokens(card(container))
    expect(tokens).toContain("bg-parchment-sheet")
    expect(tokens).not.toContain("bg-card")
  })

  it("has a 1 px border in $parchment-rule", () => {
    const { container } = render(<SourceArgumentCard text={TEXT} />)
    const tokens = classTokens(card(container))
    expect(tokens).toEqual(expect.arrayContaining(["border", "border-parchment-rule"]))
    expect(tokens).not.toContain("border-border")
  })

  it("names its toggle with the pen's text: chevron, two spaces, Show full argument", () => {
    render(<SourceArgumentCard text={TEXT} />)
    const toggle = screen.getByRole("button", { name: /Show full argument/ })
    expect(toggle.textContent).toBe("⌄  Show full argument")
  })

  it("still collapses and expands: the toggle becomes Show less and the text loses its clamp", () => {
    render(<SourceArgumentCard text={TEXT} />)
    const toggle = screen.getByRole("button", { name: /Show full argument/ })
    expect(toggle.getAttribute("aria-expanded")).toBe("false")
    fireEvent.click(toggle)
    const after = screen.getByRole("button", { name: "Show less" })
    expect(after.getAttribute("aria-expanded")).toBe("true")
    expect(screen.getByText(TEXT).className).not.toContain("line-clamp-7")
  })
})
