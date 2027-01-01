import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { AppHeader } from "@/components/design/app-header"

afterEach(() => cleanup())

// Issue 206: the phone menu is a full-width panel under the header, with the pen's 20 px padding, not a small dropdown.
describe("issue 206: the phone menu is a full-width panel under the header", () => {
  const tokensOf = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)

  it("the panel spans the header bar, with 20 px padding, the sheet fill, and no border, radius or shadow", () => {
    render(<AppHeader variant="phone" bookmarkCount={1} current="arguments" />)
    fireEvent.click(screen.getByRole("button", { name: "Menu" }))
    const tokens = tokensOf(screen.getByRole("menu"))
    expect(tokens).toEqual(
      expect.arrayContaining(["w-(--anchor-width)", "p-5", "gap-[18px]", "bg-parchment-sheet", "rounded-none", "border-0", "shadow-none"]),
    )
  })

  it("the items sit on the panel's 20 px edge, with no inset of their own", () => {
    render(<AppHeader variant="phone" bookmarkCount={1} current="arguments" />)
    fireEvent.click(screen.getByRole("button", { name: "Menu" }))
    for (const item of screen.getAllByRole("menuitem")) {
      const tokens = tokensOf(item)
      expect(tokens).toEqual(expect.arrayContaining(["px-0", "py-0"]))
      expect(tokens).not.toContain("px-2")
    }
  })
})

describe("AppHeader brand", () => {
  it("renders the compact lockup as the brand link, with no book icon or Source Serif 4 span", () => {
    render(<AppHeader variant="phone" bookmarkCount={0} />)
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
  it("phone: renders the avatar beside the Menu button, outside the menu", () => {
    render(<AppHeader variant="phone" bookmarkCount={0} />)
    const avatar = screen.getByRole("button", { name: "Account menu" })
    const menu = screen.getByRole("button", { name: "Menu" })
    expect(avatar.parentElement).toBe(menu.parentElement)
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull()
  })
})

// Issue 95: phone navigation menu, pen parity (plan-95 A1 to A6, A8).
const phoneTokens = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)
const openPhoneMenu = (bookmarkCount = 3, current?: 'arguments' | 'bookmarks') => {
  render(<AppHeader variant="phone" bookmarkCount={bookmarkCount} current={current} />)
  fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
  return screen.getAllByRole('menuitem')
}

// Settings left the header and the sidebar (issue 116): the phone menu lists only Arguments and Bookmarks.
describe('issue 116: phone menu has no Settings', () => {
  it('lists Arguments and Bookmarks only, and no link named Settings anywhere in the header', () => {
    const items = openPhoneMenu(2, 'arguments')
    expect(items.map((i) => i.getAttribute('href'))).toEqual(['/arguments', '/bookmarks'])
    expect(screen.queryByRole('menuitem', { name: 'Settings' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Settings' })).toBeNull()
  })
})

describe('issue 95 A1: phone menu items are 15px', () => {
  it('every destination carries text-[15px]', () => {
    const items = openPhoneMenu(3, 'arguments')
    expect(items).toHaveLength(2)
    for (const item of items) expect(phoneTokens(item)).toContain('text-[15px]')
  })
})

describe('issue 95 A2: the current destination is bold, accent, and ends with a check mark', () => {
  it('Arguments on the Arguments page is font-bold text-parchment-accent with a trailing check', () => {
    const items = openPhoneMenu(3, 'arguments')
    const current = screen.getByRole('menuitem', { name: 'Arguments' })
    expect(phoneTokens(current)).toEqual(expect.arrayContaining(['font-bold', 'text-parchment-accent']))
    expect(current.textContent).toBe('Arguments  ✓')
    expect(items).toContain(current)
  })
})

describe('issue 95 A3: other destinations are medium weight in the ink', () => {
  it('Bookmarks uses font-medium text-parchment-ink, not the muted ink', () => {
    openPhoneMenu(3, 'arguments')
    for (const name of [/^Bookmarks/]) {
      const item = screen.getByRole('menuitem', { name })
      expect(phoneTokens(item)).toEqual(expect.arrayContaining(['font-medium', 'text-parchment-ink']))
      expect(phoneTokens(item)).not.toContain('text-parchment-muted-ink')
      expect(phoneTokens(item)).not.toContain('font-bold')
    }
  })
})

describe('issue 95 A4: Bookmarks shows its live count', () => {
  it('reads "Bookmarks  ·  {count}" with the count in plain text', () => {
    openPhoneMenu(7, 'arguments')
    expect(screen.getByRole('menuitem', { name: /^Bookmarks/ }).textContent).toBe('Bookmarks  ·  7')
  })
})

describe('issue 95 A8: decorative marks are not announced', () => {
  it('the check mark is aria-hidden and the item name is just the label', () => {
    openPhoneMenu(3, 'arguments')
    const current = screen.getByRole('menuitem', { name: 'Arguments' })
    const check = Array.from(current.querySelectorAll('[aria-hidden="true"]')).find((el) => el.textContent?.includes('✓'))
    expect(check).toBeTruthy()
  })

  it('the item names keep the count and no separator or check text', () => {
    openPhoneMenu(2, 'bookmarks')
    const bookmarks = screen.getByRole('menuitem', { name: 'Bookmarks 2' })
    expect(bookmarks.getAttribute('href')).toBe('/bookmarks')
    expect(screen.getByRole('menuitem', { name: 'Arguments' })).toBeTruthy()
  })

  it('the Bookmarks accessible name is "Bookmarks 5" for a count of 5', () => {
    openPhoneMenu(5, 'bookmarks')
    expect(screen.getByRole('menuitem', { name: 'Bookmarks 5' }).getAttribute('href')).toBe('/bookmarks')
  })
})

describe('issue 95 A5: the phone trigger has no border or card background, and an 18px icon', () => {
  it('drops border and bg-card, keeps text-parchment-accent, and sizes the icon to 18px', () => {
    render(<AppHeader variant="phone" bookmarkCount={0} />)
    const trigger = screen.getByRole('button', { name: 'Menu' })
    const tokens = phoneTokens(trigger)
    expect(tokens.some((t) => t === 'border' || t.startsWith('border-'))).toBe(false)
    expect(tokens).not.toContain('bg-card')
    expect(tokens).toContain('text-parchment-accent')
    expect(trigger.querySelector('svg')?.getAttribute('class')).toContain('size-[18px]')
  })

  it('has a 44px hit area (min-h-11 and min-w-11) around the 18px icon, with no border or card background', () => {
    render(<AppHeader variant="phone" bookmarkCount={0} />)
    const trigger = screen.getByRole('button', { name: 'Menu' })
    const tokens = phoneTokens(trigger)
    expect(tokens).toContain('min-h-11')
    expect(tokens).toContain('min-w-11')
    expect(tokens.some((t) => t === 'border' || t.startsWith('border-'))).toBe(false)
    expect(tokens).not.toContain('bg-card')
    expect(trigger.querySelector('svg')?.getAttribute('class')).toContain('size-[18px]')
  })
})

// Guard, not a new behaviour: the focus ring comes from the ui/dropdown-menu primitive that the
// trigger wraps, so this passes on the original header too. It keeps the ring from being lost.
describe('issue 95 A6 (guard, passes on the original): the phone trigger keeps its keyboard focus ring and name', () => {
  it('still has a focus-visible ring and is named Menu', () => {
    render(<AppHeader variant="phone" bookmarkCount={0} />)
    const trigger = screen.getByRole('button', { name: 'Menu' })
    expect(phoneTokens(trigger).some((t) => t.startsWith('focus-visible:ring'))).toBe(true)
  })
})
