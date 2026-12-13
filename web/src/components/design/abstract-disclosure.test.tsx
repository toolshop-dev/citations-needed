import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { AbstractDisclosure } from "@/components/design/abstract-disclosure"

afterEach(() => cleanup())

const text = "An abstract about claims and sources."

describe("AbstractDisclosure pen values", () => {
  it("sets the abstract body in 14 px muted ink", () => {
    render(<AbstractDisclosure abstract={text} />)
    const body = screen.getByText(text)
    expect(body.className).toContain("text-sm")
    expect(body.className).toContain("text-parchment-muted-ink")
  })

  it("reads ⌄  Show full abstract at 13 px semibold accent, with no underline", () => {
    render(<AbstractDisclosure abstract={text} />)
    const toggle = screen.getByRole("button", { name: /Show full abstract/ })
    expect(toggle.textContent).toBe("⌄  Show full abstract")
    expect(toggle.className).toContain("text-[13px]")
    expect(toggle.className).toContain("font-semibold")
    expect(toggle.className).toContain("text-parchment-accent")
    expect(toggle.className).not.toContain("underline")
  })

  it("reads ⌃  Hide full abstract when expanded, with the same styling", () => {
    render(<AbstractDisclosure abstract={text} />)
    fireEvent.click(screen.getByRole("button", { name: /Show full abstract/ }))
    const toggle = screen.getByRole("button", { name: /Hide full abstract/ })
    expect(toggle.textContent).toBe("⌃  Hide full abstract")
    expect(toggle.className).toContain("text-[13px]")
    expect(toggle.className).toContain("text-parchment-accent")
  })
})
