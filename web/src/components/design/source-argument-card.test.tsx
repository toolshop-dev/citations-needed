import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { SourceArgumentCard } from "@/components/design/source-argument-card"
import { clearSelection, selectText } from "@/test/selection"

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
    const toggle = screen.getByRole("button", { name: /Show full argument/ })
    expect(toggle.getAttribute("aria-expanded")).toBe("false")
    fireEvent.click(toggle)
    const after = screen.getByRole("button", { name: "Show less" })
    expect(after.getAttribute("aria-expanded")).toBe("true")
    expect(screen.getByText(TEXT).className).not.toContain("line-clamp-7")
  })

  it("shows the structuring panel and keeps the text read-only while structuring", () => {
    const { container } = render(<SourceArgumentCard text={TEXT} structuring />)
    expect(screen.getByRole("status").textContent).toContain("Structuring argument…")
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

describe("criterion B2: a selected passage is reported", () => {
  afterEach(() => clearSelection())

  it("calls onPassageSelected with the range and its quote on mouseup over a selection in the text", () => {
    const onPassageSelected = vi.fn()
    render(<SourceArgumentCard text={TEXT} onPassageSelected={onPassageSelected} />)
    const paragraph = screen.getByText(TEXT)
    selectText(paragraph.firstChild!, 0, 6)
    fireEvent.mouseUp(paragraph)
    expect(onPassageSelected).toHaveBeenCalledWith({ start: 0, end: 6, quote: "Cities" })
  })

  it("reports a passage that runs across a linked span, with the offsets of the whole text", () => {
    const onPassageSelected = vi.fn()
    const linked = { id: 1, start: 0, end: 6, quote: "Cities", status: "found" as const, claims: [], bookmarks: [] }
    const { container } = render(<SourceArgumentCard text={TEXT} spans={[linked]} onPassageSelected={onPassageSelected} />)
    const mark = container.querySelector('mark[data-slot="span-highlight"]')!
    const rest = mark.nextSibling!.firstChild!
    selectText(mark.firstChild!, 2, 6)
    fireEvent.mouseUp(container.querySelector("p")!)
    expect(onPassageSelected).toHaveBeenLastCalledWith({ start: 2, end: 6, quote: "ties" })
    selectText(rest, 0, 3)
    fireEvent.mouseUp(container.querySelector("p")!)
    expect(onPassageSelected).toHaveBeenLastCalledWith({ start: 6, end: 9, quote: " sh" })
  })

  it("does not report a collapsed selection, or a mouseup outside the text", () => {
    const onPassageSelected = vi.fn()
    render(<SourceArgumentCard text={TEXT} onPassageSelected={onPassageSelected} />)
    const paragraph = screen.getByText(TEXT)
    selectText(paragraph.firstChild!, 3, 3)
    fireEvent.mouseUp(paragraph)
    fireEvent.mouseUp(screen.getByRole("button", { name: /Show full argument/ }))
    expect(onPassageSelected).not.toHaveBeenCalled()
  })
})

describe("criterion 13: source argument body", () => {
  it("sets the body in Source Serif 4 15 px at 1.36 line height", () => {
    const { container } = render(<SourceArgumentCard text={TEXT} />)
    const body = container.querySelector('[data-slot="source-argument-card"] p') as HTMLElement
    expect(body.className).toContain("font-heading")
    expect(body.className).toContain("text-[15px]")
    expect(body.className).toContain("leading-[1.36]")
  })
})
