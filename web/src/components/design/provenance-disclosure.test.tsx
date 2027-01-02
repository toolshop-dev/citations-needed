import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ProvenanceDisclosure } from "@/components/design/provenance-disclosure"
import { shortDate } from "@/lib/format"
import { BOOKMARK_FIXTURE } from "@/test/bookmark-fixture"
import type { ProvenanceRecord } from "@/types/bookmarks"

afterEach(() => cleanup())

const p = BOOKMARK_FIXTURE.provenance as ProvenanceRecord

const renderOpen = () =>
  render(<ProvenanceDisclosure provenance={p} crossReferences={null} onOpenBookmark={vi.fn()} defaultOpen />)

describe("criterion 15: provenance panel and labels", () => {
  it("sets the expanded block on the annotation paper background", () => {
    renderOpen()
    const panel = screen.getByText("WHY IT WAS RECOMMENDED").closest("[class*='bg-parchment-annotation-paper']")
    expect(panel).not.toBeNull()
  })

  it("sets the trigger in 13 px semibold accent, with a leading › when closed and ⌃ when open", () => {
    renderOpen()
    const trigger = screen.getByRole("button", { name: "How this was found" })
    expect(trigger.className).toContain("text-[13px]")
    expect(trigger.className).toContain("font-semibold")
    expect(trigger.className).toContain("text-parchment-accent")
    // Both glyphs are in the trigger; CSS shows one of them by the panel's open state.
    const closed = trigger.querySelector("span.group-data-\\[panel-open\\]\\:hidden")
    const open = trigger.querySelector("span.group-data-\\[panel-open\\]\\:inline")
    expect(closed?.textContent).toBe("›")
    expect(open?.textContent).toBe("⌃")
  })

  it("sets the row labels in 11 px uppercase, tracked 1.25 px", () => {
    renderOpen()
    const label = screen.getByText("WHY IT WAS RECOMMENDED")
    expect(label.className).toContain("text-[11px]")
    expect(label.className).toContain("uppercase")
    expect(label.className).toContain("tracking-[1.25px]")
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
    expect(screen.getByText("RUN CHOICES")).toBeTruthy()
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
    const queries = screen.getByText("SEARCH QUERIES").closest("div")
    const candidates = screen.getByText("CANDIDATES").closest("div")
    expect(queries?.textContent).toContain("None")
    expect(candidates?.textContent).toContain("None")
  })
})

// Pen "Bookmarks · provenance · Phone" (HfBJ6): the expanded provenance block's labels, copy and spacing.
describe("pen: Bookmarks · provenance (HfBJ6)", () => {
  it("uses the pen's section labels, in its order", () => {
    renderOpen()
    const labels = ["WHY IT WAS RECOMMENDED", "CLAIM PATH", "EVIDENCE AND RECENCY", "GAP NOTE", "SUB-CLAIMS SENT AS CONTEXT", "SEARCH QUERIES", "CANDIDATES", "RUN CHOICES", "SAVED"]
    for (const label of labels) expect(screen.getByText(label).tagName).toBe("DT")
    const dts = Array.from(document.querySelectorAll("dt")).map((dt) => dt.textContent)
    expect(dts).toEqual(labels)
  })

  it("joins the claim path with an arrow", () => {
    renderOpen()
    expect(screen.getByText(p.claimPath.join(" → "))).toBeTruthy()
  })

  it("shows the saved date as day, short month and year, with no prefix", () => {
    renderOpen()
    expect(screen.getByText(shortDate(p.savedAt))).toBeTruthy()
    expect(screen.getByText("3 Nov 2026")).toBeTruthy()
  })

  it("uses the pen's 15 px padding, 11 px gap, and 13 px muted values with 1.44 line height", () => {
    renderOpen()
    const block = screen.getByText("WHY IT WAS RECOMMENDED").closest("[class*='bg-parchment-annotation-paper']") as HTMLElement
    expect(block.className).toContain("p-[15px]")
    expect(block.querySelector("dl")?.className).toContain("gap-[11px]")
    const value = screen.getByText(p.why)
    expect(value.className).toContain("leading-[1.44]")
    expect(value.className).toContain("text-[13px]")
  })
})

describe("pen state: Bookmarks · provenance (HfBJ6)", () => {
  it("pen: Bookmarks · provenance (HfBJ6)", () => {
    renderOpen()
    expect(screen.getByText("WHY IT WAS RECOMMENDED")).toBeTruthy()
    expect(screen.getByText(p.claimPath.join(" → "))).toBeTruthy()
    expect(screen.getByText("RUN CHOICES")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Argument text at time of saving" })).toBeTruthy()
  })
})
