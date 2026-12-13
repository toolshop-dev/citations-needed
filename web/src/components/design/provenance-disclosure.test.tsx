import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ProvenanceDisclosure } from "@/components/design/provenance-disclosure"
import { BOOKMARK_FIXTURE } from "@/test/bookmark-fixture"
import type { ProvenanceRecord } from "@/types/bookmarks"

afterEach(() => cleanup())

const p = BOOKMARK_FIXTURE.provenance as ProvenanceRecord

const renderOpen = () =>
  render(<ProvenanceDisclosure provenance={p} crossReferences={null} onOpenBookmark={vi.fn()} defaultOpen />)

describe("criterion 15: provenance panel and labels", () => {
  it("sets the panel on the annotation paper background", () => {
    renderOpen()
    const panel = screen.getByRole("button", { name: "How this was found" }).closest("[class*='bg-parchment-annotation-paper']")
    expect(panel).not.toBeNull()
  })

  it("sets the trigger in 13 px semibold accent with a leading ›", () => {
    renderOpen()
    const trigger = screen.getByRole("button", { name: "How this was found" })
    expect(trigger.className).toContain("text-[13px]")
    expect(trigger.className).toContain("font-semibold")
    expect(trigger.className).toContain("text-parchment-accent")
    expect(trigger.textContent).toContain("›")
  })

  it("sets the row labels in 11 px uppercase tracked type", () => {
    renderOpen()
    const label = screen.getByText("Why recommended")
    expect(label.className).toContain("text-[11px]")
    expect(label.className).toContain("uppercase")
    expect(label.className).toContain("tracking-wider")
    expect(label.className).toContain("font-bold")
    expect(label.className).toContain("text-parchment-accent")
  })

  it("sets the row values in 13 px muted ink", () => {
    renderOpen()
    const value = screen.getByText(p.why)
    expect(value.className).toContain("text-[13px]")
    expect(value.className).toContain("text-parchment-muted-ink")
  })

  it("uses the pen's wording for the run choices and the saved argument text", () => {
    renderOpen()
    expect(screen.getByText("Run choices")).toBeTruthy()
    expect(screen.queryByText("Models and effort")).toBeNull()
    expect(screen.getByRole("button", { name: "Argument text at time of saving" })).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Argument text as it was" })).toBeNull()
  })
})

describe("empty provenance lists", () => {
  it("show None in the search queries and candidates rows when the lists are empty", () => {
    render(
      <ProvenanceDisclosure
        provenance={{ ...p, queries: [], candidates: [] }}
        crossReferences={null}
        onOpenBookmark={vi.fn()}
        defaultOpen
      />,
    )
    const queries = screen.getByText("Search queries").closest("div")
    const candidates = screen.getByText("Candidates").closest("div")
    expect(queries?.textContent).toContain("None")
    expect(candidates?.textContent).toContain("None")
  })
})
