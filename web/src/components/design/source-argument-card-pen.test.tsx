import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { SourceArgumentCard } from "@/components/design/source-argument-card"

// Pen: Argument Workspace · Source and claims (HSSc8). The source column is a sheet with no border; its toolbar is 28 px
// high with a 1 px bottom rule and a 10 px label; the argument text is Inter 16 in ink, shown in full with no toggle.
// In the source overlay (UhWnC) the toolbar carries a 28 px reveal icon.

afterEach(() => cleanup())

const TEXT = "Cities should charge drivers to enter their busiest districts."
const classTokens = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)

const card = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-slot="source-argument-card"]') as HTMLElement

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

  it("shows the reveal control only when the reading pane clips the source, and calls it", () => {
    const reveal = vi.fn()
    const { rerender } = render(<SourceArgumentCard text={TEXT} />)
    expect(screen.queryByRole("button", { name: "Show the full source argument" })).toBeNull()
    rerender(<SourceArgumentCard text={TEXT} onReveal={reveal} />)
    fireEvent.click(screen.getByRole("button", { name: "Show the full source argument" }))
    expect(reveal).toHaveBeenCalledTimes(1)
  })
})
