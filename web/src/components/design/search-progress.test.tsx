import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { SearchProgress } from "@/components/design/search-progress"

afterEach(() => cleanup())

describe("SearchProgress card", () => {
  it("sits in a bordered card with the active wash, 6 px radius and 14 px padding", () => {
    render(<SearchProgress stage="searching" />)
    const card = screen.getByRole("status")
    expect(card.className).toContain("border")
    expect(card.className).toContain("bg-parchment-active-wash")
    expect(card.className).toContain("rounded-[6px]")
    expect(card.className).toContain("p-3.5")
  })

  it("sets the step list in 12 px text", () => {
    render(<SearchProgress stage="searching" />)
    const steps = screen.getAllByRole("listitem")
    expect(steps).toHaveLength(3)
    for (const step of steps) expect(step.className).toContain("text-[12px]")
  })

  it("draws a check, a current-dot or an empty circle icon for each step", () => {
    render(<SearchProgress stage="searching" />)
    const steps = screen.getAllByRole("listitem")
    for (const step of steps) expect(step.querySelector("svg")).not.toBeNull()
  })

  it("sets the explanation in the progress ink", () => {
    render(<SearchProgress stage="searching" />)
    const explanation = screen.getByText("Looking for relevant works in the scholarly index.")
    expect(explanation.className).toContain("text-parchment-progress-ink")
  })
})

// The pen's values for the searching panel (#91): gap 9, a 16 px indeterminate icon beside the 14 px heading,
// a stage list with gap 4 and 4 px top padding, 16 px stage icons, the current stage bold in accent, pending stages in progress ink.
describe("SearchProgress matches the pen (#91)", () => {
  it("sets a 9 px gap between the panel's children", () => {
    render(<SearchProgress stage="searching" />)
    expect(screen.getByRole("status").className).toContain("gap-[9px]")
  })

  it("puts a 16 px indeterminate icon beside the 14 px bold heading", () => {
    render(<SearchProgress stage="searching" />)
    const heading = screen.getByText("Searching OpenAlex…")
    expect(heading.className).toContain("text-[14px]")
    expect(heading.className).toContain("font-bold")
    const icon = heading.parentElement?.querySelector("svg")
    expect(icon?.getAttribute("class")).toContain("size-4")
    expect(icon?.getAttribute("class")).toContain("text-parchment-accent")
  })

  it("lists the stages in a gap-4 column with 4 px top padding", () => {
    render(<SearchProgress stage="searching" />)
    const list = screen.getByRole("list")
    expect(list.className).toContain("gap-1")
    expect(list.className).toContain("pt-1")
  })

  it("draws 16 px stage icons", () => {
    render(<SearchProgress stage="searching" />)
    for (const item of screen.getAllByRole("listitem")) {
      expect(item.querySelector("svg")?.getAttribute("class")).toContain("size-4")
    }
  })

  it("sets the current stage name bold in accent", () => {
    render(<SearchProgress stage="searching" />)
    const current = screen.getByText("Search OpenAlex").closest("li")
    expect(current?.className).toContain("font-bold")
    expect(current?.className).toContain("text-parchment-accent")
  })

  it("sets pending stage names in progress ink, not bold", () => {
    render(<SearchProgress stage="searching" />)
    const pending = screen.getByText("Choose matches").closest("li")
    expect(pending?.className).toContain("text-parchment-progress-ink")
    expect(pending?.className).not.toContain("font-semibold")
    expect(pending?.querySelector("svg")?.getAttribute("class")).toContain("text-parchment-pending-ink")
  })
})
