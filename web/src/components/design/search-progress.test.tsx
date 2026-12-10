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
