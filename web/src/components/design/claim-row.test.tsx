import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ClaimRow } from "@/components/design/claim-row"
import { CLAIM_ROW_STATES, type ClaimRowState } from "@/components/design/claim-row-state"

afterEach(() => cleanup())

const base = {
  text: "Rents rise when supply is short",
  evidence: "statistic" as const,
  state: "flagged" as ClaimRowState,
  subclaimCount: 0,
}

const rootOf = (container: HTMLElement) => container.querySelector('[data-slot="claim-row"]') as HTMLElement
const trigger = (container: HTMLElement) => container.querySelector('[data-slot="collapsible-trigger"]')

describe("criterion 5: ClaimRow", () => {
  for (const state of CLAIM_ROW_STATES) {
    it(`renders a root with data-state="${state}"`, () => {
      const { container } = render(<ClaimRow {...base} state={state} />)
      expect(rootOf(container).getAttribute("data-state")).toBe(state)
    })
  }

  it("shows the evidence label as text", () => {
    render(<ClaimRow {...base} evidence="statistic" />)
    expect(screen.getByText("Statistic needed")).toBeTruthy()
  })

  it("shows Find reading for every state except searching and unflagged", () => {
    for (const state of CLAIM_ROW_STATES) {
      const { unmount } = render(<ClaimRow {...base} state={state} />)
      const found = screen.queryByRole("button", { name: "Find reading" })
      expect(found !== null, state).toBe(state !== "searching" && state !== "unflagged")
      unmount()
    }
  })

  it("calls onFindReading from the Find reading action", () => {
    const onFindReading = vi.fn()
    render(<ClaimRow {...base} onFindReading={onFindReading} />)
    fireEvent.click(screen.getByRole("button", { name: "Find reading" }))
    expect(onFindReading).toHaveBeenCalledOnce()
  })

  it("shows Searching… in place of the action while searching", () => {
    render(<ClaimRow {...base} state="searching" />)
    expect(screen.getByText("Searching…")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Find reading" })).toBeNull()
  })

  it("shows no action when unflagged", () => {
    render(<ClaimRow {...base} state="unflagged" evidence="holds" />)
    expect(screen.queryByRole("button", { name: "Find reading" })).toBeNull()
    expect(screen.queryByText("Searching…")).toBeNull()
  })

  it("renders the collapsible trigger only when subclaimCount > 0 and children are present", () => {
    const { container, unmount } = render(
      <ClaimRow {...base} state="parent" subclaimCount={2}>
        <ClaimRow {...base} text="Child" state="nested" />
      </ClaimRow>,
    )
    expect(trigger(container)).not.toBeNull()
    unmount()
    const leaf = render(<ClaimRow {...base} state="flagged" subclaimCount={0} />)
    expect(trigger(leaf.container)).toBeNull()
  })

  it("renders no trigger with subclaimCount 2 and no children", () => {
    const { container } = render(<ClaimRow {...base} state="parent" subclaimCount={2} />)
    expect(trigger(container)).toBeNull()
    expect(container.querySelector("[aria-expanded]")).toBeNull()
  })

  it("pluralises the trigger label: 1 sub-claim, 2 sub-claims", () => {
    const child = <ClaimRow {...base} text="Child" state="nested" />
    const { unmount } = render(<ClaimRow {...base} state="parent" subclaimCount={1}>{child}</ClaimRow>)
    expect(screen.getByText("1 sub-claim")).toBeTruthy()
    unmount()
    render(<ClaimRow {...base} state="parent" subclaimCount={2}>{child}</ClaimRow>)
    expect(screen.getByText("2 sub-claims")).toBeTruthy()
  })

  it("never shows Find reading for holds-as-stated, whatever the state", () => {
    for (const state of CLAIM_ROW_STATES) {
      const { unmount } = render(<ClaimRow {...base} state={state} evidence="holds" />)
      expect(screen.queryByRole("button", { name: "Find reading" }), state).toBeNull()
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
