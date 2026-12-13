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

describe("AC18: the account avatar is separate from primary navigation", () => {
  it("desktop: renders the avatar after the Main nav, not inside it, at the end of the row", () => {
    render(<AppHeader variant="desktop" bookmarkCount={0} />)
    const avatar = screen.getByRole("button", { name: "Account menu" })
    const nav = screen.getByRole("navigation", { name: "Main" })
    expect(nav.contains(avatar)).toBe(false)
    expect(nav.compareDocumentPosition(avatar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole("link", { name: "Settings" }).compareDocumentPosition(avatar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("phone: renders the avatar beside the Menu button, outside the menu", () => {
    render(<AppHeader variant="phone" bookmarkCount={0} />)
    const avatar = screen.getByRole("button", { name: "Account menu" })
    const menu = screen.getByRole("button", { name: "Menu" })
    expect(avatar.parentElement).toBe(menu.parentElement)
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull()
  })
})
