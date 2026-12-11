import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { AppHeader } from "@/components/design/app-header"

afterEach(() => cleanup())

describe("AppHeader brand", () => {
  it("renders the brand in Newsreader 24 px semibold, preceded by a book icon", () => {
    render(<AppHeader variant="desktop" bookmarkCount={0} />)
    const brand = screen.getByRole("link", { name: /Citations Needed/ })
    const name = brand.querySelector("span")
    expect(name?.className).toContain("font-heading")
    expect(name?.className).toContain("text-[24px]")
    expect(name?.className).toContain("font-semibold")
    const icon = brand.querySelector("svg")
    expect(icon).not.toBeNull()
    expect(icon?.getAttribute("class")).toContain("size-[18px]")
  })
})

describe("AppHeader phone menu", () => {
  it("shows an icon menu button labelled Menu, with no Menu text", () => {
    render(<AppHeader variant="phone" bookmarkCount={0} />)
    const button = screen.getByRole("button", { name: "Menu" })
    expect(button.querySelector("svg")).not.toBeNull()
    expect(button.textContent).toBe("")
    expect(screen.queryByText("Menu ⌄")).toBeNull()
    expect(screen.queryByText(/^Menu/)).toBeNull()
  })
})
