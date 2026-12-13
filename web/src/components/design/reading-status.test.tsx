import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ReadingStatusControl } from "@/components/design/reading-status"

afterEach(() => cleanup())

describe("ReadingStatusControl pressed state", () => {
  it("fills the pressed status with solid accent and sheet text", () => {
    render(<ReadingStatusControl value="Read" onValueChange={vi.fn()} />)
    const pressed = screen.getByRole("button", { name: "Read" })
    expect(pressed.getAttribute("aria-pressed")).toBe("true")
    expect(pressed.className).toContain("data-[pressed]:bg-parchment-accent")
    expect(pressed.className).toContain("data-[pressed]:text-parchment-sheet")
  })
})
