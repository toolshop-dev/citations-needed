import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ClaimRow } from "@/components/design/claim-row"
import { CLAIM_ROW_STATES, type ClaimRowState } from "@/components/design/claim-row-state"

afterEach(() => cleanup())

const base = {
  text: "Rents rise when supply is short",
  evidence: "statistic" as const,
  state: "flagged" as ClaimRowState,
}

const rootOf = (container: HTMLElement) => container.querySelector('[data-slot="claim-row"]') as HTMLElement

describe("ClaimRow", () => {
  for (const state of CLAIM_ROW_STATES) {
    it(`renders a root with data-state="${state}"`, () => {
      const { container } = render(<ClaimRow {...base} state={state} />)
      expect(rootOf(container).getAttribute("data-state")).toBe(state)
    })
  }

  it("sets the claim text in 14 px semibold with 1.46 line height, not 15 px", () => {
    render(<ClaimRow {...base} />)
    const text = screen.getByText(base.text)
    expect(text.className).toContain("text-sm")
    expect(text.className).toContain("font-semibold")
    expect(text.className).toContain("leading-[1.46]")
    expect(text.className).not.toContain("text-[15px]")
  })

  it("labels the action Find reading with an arrow", () => {
    render(<ClaimRow {...base} />)
    expect(screen.getByRole("button", { name: "Find reading →" }).textContent).toBe("Find reading →")
  })

  it("shows the evidence label as text", () => {
    render(<ClaimRow {...base} evidence="statistic" />)
    expect(screen.getByText("Statistic needed")).toBeTruthy()
  })

  it("shows Find reading for every state except searching and unflagged", () => {
    for (const state of CLAIM_ROW_STATES) {
      const { unmount } = render(<ClaimRow {...base} state={state} />)
      const found = screen.queryByRole("button", { name: "Find reading →" })
      expect(found !== null, state).toBe(state !== "searching" && state !== "unflagged")
      unmount()
    }
  })

  it("calls onFindReading from the Find reading action", () => {
    const onFindReading = vi.fn()
    render(<ClaimRow {...base} onFindReading={onFindReading} />)
    fireEvent.click(screen.getByRole("button", { name: "Find reading →" }))
    expect(onFindReading).toHaveBeenCalledOnce()
  })

  it("shows Searching… in place of the action while searching", () => {
    render(<ClaimRow {...base} state="searching" />)
    expect(screen.getByText("Searching…")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Find reading →" })).toBeNull()
  })

  it("shows no action when unflagged", () => {
    render(<ClaimRow {...base} state="unflagged" evidence="holds" />)
    expect(screen.queryByRole("button", { name: "Find reading →" })).toBeNull()
    expect(screen.queryByText("Searching…")).toBeNull()
  })

  it("has no sub-claim count, nested rows or expand control, whatever props it is given", () => {
    // Props the row no longer takes are passed through a spread, so the test checks the rendered output alone.
    const retired = { subclaimCount: 2, expanded: true, children: <span>Nested child</span> }
    const { container } = render(<ClaimRow {...base} {...retired} />)
    expect(screen.queryByText("Nested child")).toBeNull()
    expect(screen.queryByText(/sub-claim/)).toBeNull()
    expect(container.querySelector('[data-slot="collapsible-trigger"]')).toBeNull()
    expect(container.querySelector("[aria-expanded]")).toBeNull()
  })

  it("never shows Find reading for holds-as-stated, whatever the state", () => {
    for (const state of CLAIM_ROW_STATES) {
      const { unmount } = render(<ClaimRow {...base} state={state} evidence="holds" />)
      expect(screen.queryByRole("button", { name: "Find reading →" }), state).toBeNull()
      unmount()
    }
  })

  it("shows Reading saved when readingSaved is true", () => {
    const { unmount } = render(<ClaimRow {...base} readingSaved />)
    expect(screen.getByText("Reading saved")).toBeTruthy()
    unmount()
    render(<ClaimRow {...base} readingSaved={false} />)
    expect(screen.queryByText("Reading saved")).toBeNull()
  })
})
