import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { SourceArgumentCard } from "@/components/design/source-argument-card"

afterEach(() => cleanup())

const TEXT = "Cities should build more housing because rents rise when supply is short."

describe("criterion 4: SourceArgumentCard", () => {
  it("has a read-only text with no editable control inside", () => {
    const { container } = render(<SourceArgumentCard text={TEXT} />)
    expect(container.querySelector("textarea, input, [contenteditable]")).toBeNull()
    expect(screen.getByText(TEXT)).toBeTruthy()
  })

  it("clamps the text to seven lines by a class", () => {
    render(<SourceArgumentCard text={TEXT} />)
    expect(screen.getByText(TEXT).className).toContain("line-clamp-7")
  })

  it("toggles between Show full argument and Show less", () => {
    render(<SourceArgumentCard text={TEXT} />)
    const toggle = screen.getByRole("button", { name: "Show full argument" })
    expect(toggle.getAttribute("aria-expanded")).toBe("false")
    fireEvent.click(toggle)
    const after = screen.getByRole("button", { name: "Show less" })
    expect(after.getAttribute("aria-expanded")).toBe("true")
    expect(screen.getByText(TEXT).className).not.toContain("line-clamp-7")
  })

  it("shows Structuring… and keeps the text read-only while structuring", () => {
    const { container } = render(<SourceArgumentCard text={TEXT} structuring />)
    expect(screen.getByRole("status").textContent).toBe("Structuring…")
    expect(container.querySelector("textarea, input, [contenteditable]")).toBeNull()
    expect(screen.getByText(TEXT)).toBeTruthy()
  })
})

describe("criterion 1 and 3: linked spans in the argument view", () => {
  const found = {
    id: 1,
    start: 0,
    end: 18,
    quote: "Rents rise when",
    status: "found" as const,
    claims: [{ id: 7, text: "Rents rise with supply." }, { id: 8, text: "Supply limits rents." }],
    bookmarks: [{ id: 3, title: "Housing supply and rents" }],
  }
  const lost = { ...found, id: 2, status: "lost" as const, quote: "Gone passage", claims: [], bookmarks: [] }

  it("highlights a found span in the text and lists the claims and bookmarks behind it", () => {
    const { container } = render(<SourceArgumentCard text={TEXT} spans={[found]} />)
    const mark = container.querySelector('mark[data-slot="span-highlight"]')
    expect(mark?.textContent).toBe(TEXT.slice(0, 18))
    expect(screen.getByRole("list", { name: "Linked passages" })).toBeTruthy()
    expect(screen.getByText("Rents rise with supply.")).toBeTruthy()
    expect(screen.getByText("Supply limits rents.")).toBeTruthy()
    expect(screen.getByText("Housing supply and rents")).toBeTruthy()
  })

  it("marks a lost span as lost, shows its saved quote, and does not highlight it", () => {
    const { container } = render(<SourceArgumentCard text={TEXT} spans={[lost]} />)
    expect(container.querySelector('mark[data-slot="span-highlight"]')).toBeNull()
    expect(screen.getByText(/Passage changed/)).toBeTruthy()
    expect(screen.getByText("Gone passage")).toBeTruthy()
  })
})

