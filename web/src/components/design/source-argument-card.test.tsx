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
