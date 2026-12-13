import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { AccountMenu } from "@/components/design/account-menu"

afterEach(() => cleanup())

// criterion 11: closed trigger
describe("AC11: the account menu trigger when closed", () => {
  it("renders a button named Account menu with aria-haspopup menu and aria-expanded false", () => {
    render(<AccountMenu onNavigate={vi.fn()} onSignOut={vi.fn()} />)
    const trigger = screen.getByRole("button", { name: "Account menu" })
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu")
    expect(trigger.getAttribute("aria-expanded")).toBe("false")
  })
})

// criterion 12: open menu
describe("AC12: the open account menu", () => {
  it("sets aria-expanded true and shows a menu with the three items, User preferences disabled", () => {
    render(<AccountMenu onNavigate={vi.fn()} onSignOut={vi.fn()} />)
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }))

    expect(screen.getByRole("button", { name: "Account menu" }).getAttribute("aria-expanded")).toBe("true")
    const menu = screen.getByRole("menu")
    expect(within(menu).getByRole("menuitem", { name: /Model settings/ })).toBeTruthy()
    const prefs = within(menu).getByRole("menuitem", { name: /User preferences/ })
    expect(prefs.getAttribute("aria-disabled")).toBe("true")
    expect(within(menu).getByRole("menuitem", { name: /Sign out/ })).toBeTruthy()
    expect(within(menu).getByText("Coming later")).toBeTruthy()
  })
})

// criterion 13: heading and separator
describe("AC13: heading and separator in the open menu", () => {
  it("renders the ACCOUNT heading and a role separator inside the menu", () => {
    render(<AccountMenu onNavigate={vi.fn()} onSignOut={vi.fn()} defaultOpen />)
    const menu = screen.getByRole("menu")
    expect(within(menu).getByText("ACCOUNT")).toBeTruthy()
    expect(within(menu).getByRole("separator")).toBeTruthy()
  })
})

// criterion 14: Model settings link
describe("AC14: Model settings", () => {
  it("is a link to #/settings and calls onNavigate with /settings", () => {
    const onNavigate = vi.fn()
    render(<AccountMenu onNavigate={onNavigate} onSignOut={vi.fn()} defaultOpen />)
    const link = screen.getByRole("menuitem", { name: /Model settings/ })
    expect(link.tagName).toBe("A")
    expect(link.getAttribute("href")).toBe("#/settings")
    fireEvent.click(link)
    expect(onNavigate).toHaveBeenCalledWith("/settings")
  })
})

// criterion 15: Sign out and the disabled item
describe("AC15: Sign out and User preferences", () => {
  it("Sign out calls onSignOut", () => {
    const onSignOut = vi.fn()
    render(<AccountMenu onNavigate={vi.fn()} onSignOut={onSignOut} defaultOpen />)
    fireEvent.click(screen.getByRole("menuitem", { name: /Sign out/ }))
    expect(onSignOut).toHaveBeenCalledTimes(1)
  })

  it("clicking the disabled User preferences item calls nothing", () => {
    const onNavigate = vi.fn()
    const onSignOut = vi.fn()
    render(<AccountMenu onNavigate={onNavigate} onSignOut={onSignOut} defaultOpen />)
    fireEvent.click(screen.getByRole("menuitem", { name: /User preferences/ }))
    expect(onNavigate).not.toHaveBeenCalled()
    expect(onSignOut).not.toHaveBeenCalled()
  })
})

// criterion 20 and 4: keyboard behaviour
describe("AC20: keyboard behaviour of the account menu", () => {
  it("Enter on the focused trigger opens the menu, ArrowDown skips the disabled item, Escape closes and returns focus to the trigger", async () => {
    render(<AccountMenu onNavigate={vi.fn()} onSignOut={vi.fn()} />)
    const trigger = screen.getByRole("button", { name: "Account menu" })
    trigger.focus()
    expect(document.activeElement).toBe(trigger)

    // Enter on a native button makes the browser send a click; jsdom does not, so the test sends that click itself.
    expect(trigger.tagName).toBe("BUTTON")
    fireEvent.keyDown(trigger, { key: "Enter" })
    fireEvent.click(trigger)
    const menu = await screen.findByRole("menu")
    expect(trigger.getAttribute("aria-expanded")).toBe("true")

    const modelSettings = within(menu).getByRole("menuitem", { name: /Model settings/ })
    modelSettings.focus()
    fireEvent.keyDown(modelSettings, { key: "ArrowDown" })
    expect(document.activeElement?.textContent).toContain("Sign out")

    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" })
    await vi.waitFor(() => expect(screen.queryByRole("menu")).toBeNull())
    expect(document.activeElement).toBe(trigger)
  })
})
