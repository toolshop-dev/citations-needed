import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { AppHeader } from "@/components/design/app-header"

afterEach(() => cleanup())

describe("AppHeader brand", () => {
  it("renders the compact lockup as the brand link, with no book icon or Source Serif 4 span", () => {
    render(<AppHeader variant="desktop" bookmarkCount={0} />)
    const brand = screen.getByRole("link", { name: "Citations Needed" })
    const img = brand.querySelector("img")
    expect(img?.getAttribute("src")).toContain("OlrYT.svg")
    expect(img?.getAttribute("alt")).toBe("Citations Needed")
    expect(brand.querySelector("svg")).toBeNull()
    expect(brand.querySelector("span")).toBeNull()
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
