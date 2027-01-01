import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { AppSidebar } from "@/components/design/app-sidebar"

beforeEach(() => localStorage.clear())
afterEach(() => cleanup())

const classTokens = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)
const expectTokens = (el: Element, tokens: string[]) => {
  for (const t of tokens) expect(classTokens(el), `missing ${t}`).toContain(t)
}

const sidebar = () => screen.getByRole("complementary")
const toggle = () => screen.getByRole("button", { name: /^(Collapse|Expand) sidebar$/ })

describe("issue 116: sidebar width and toggle", () => {
  it("is 248px wide when expanded", () => {
    render(<AppSidebar bookmarkCount={2} />)
    expectTokens(sidebar(), ["w-[248px]"])
  })

  it("the toggle is aria-expanded true and labelled Collapse sidebar when expanded", () => {
    render(<AppSidebar bookmarkCount={2} />)
    const button = screen.getByRole("button", { name: "Collapse sidebar" })
    expect(button.getAttribute("aria-expanded")).toBe("true")
  })

  it("clicking the toggle collapses to 72px with label Expand sidebar and aria-expanded false, and clicking again expands", () => {
    render(<AppSidebar bookmarkCount={2} />)
    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }))
    expectTokens(sidebar(), ["w-[72px]"])
    const collapsed = screen.getByRole("button", { name: "Expand sidebar" })
    expect(collapsed.getAttribute("aria-expanded")).toBe("false")
    fireEvent.click(collapsed)
    expectTokens(sidebar(), ["w-[248px]"])
    expect(screen.getByRole("button", { name: "Collapse sidebar" }).getAttribute("aria-expanded")).toBe("true")
  })

  it("is a full-height sticky column that does not shrink, with the parchment panel and right rule", () => {
    render(<AppSidebar bookmarkCount={0} />)
    expectTokens(sidebar(), [
      "sticky",
      "h-dvh",
      "shrink-0",
      "bg-parchment-secondary-paper",
      "border-r",
      "border-parchment-rule",
      "pt-5",
      "px-4",
      "pb-4",
      "gap-[18px]",
    ])
  })

  it("stays sticky at the top with full viewport height in both the expanded and collapsed states", () => {
    render(<AppSidebar bookmarkCount={0} />)
    expectTokens(sidebar(), ["sticky", "top-0", "h-dvh"])
    fireEvent.click(toggle())
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeTruthy()
    expectTokens(sidebar(), ["sticky", "top-0", "h-dvh"])
  })
})

describe("issue 116: expanded contents", () => {
  it("shows the sidebar wordmark as a link to Arguments", () => {
    render(<AppSidebar bookmarkCount={0} />)
    const brand = screen.getByRole("link", { name: "Citations Needed" })
    expect(brand.getAttribute("href")).toBe("/arguments")
    expect(brand.querySelector("img")?.getAttribute("src")).toContain("IS5jY.svg")
  })

  it("shows the WORKSPACE section label in 10px bold muted untracked type", () => {
    render(<AppSidebar bookmarkCount={0} />)
    const label = screen.getByText("WORKSPACE")
    expectTokens(label, ["text-[10px]", "font-bold", "text-parchment-muted-ink"])
    expect(label.className).not.toContain("tracking-")
  })

  it("lists Arguments and Bookmarks as 40px links with the bookmark count on the right", () => {
    render(<AppSidebar bookmarkCount={7} />)
    const nav = screen.getByRole("navigation", { name: "Main" })
    const links = within(nav).getAllByRole("link")
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/arguments", "/bookmarks"])
    expect(links[1].textContent).toContain("7")
    for (const link of links) expectTokens(link, ["h-10", "rounded-[6px]", "px-2.5", "gap-2.5"])
    expectTokens(links[1].querySelector("span") as HTMLElement, ["text-[11px]", "font-semibold"])
  })

  it("has the Collapse sidebar toggle, a divider, then the Account control labelled Account", () => {
    render(<AppSidebar bookmarkCount={0} />)
    expect(screen.getByRole("button", { name: "Collapse sidebar" }).textContent).toContain("Collapse sidebar")
    expect(screen.getByRole("separator")).toBeTruthy()
    const account = screen.getByRole("button", { name: "Account menu" })
    expect(account.textContent).toContain("Account")
    expectTokens(account, ["w-full"])
  })

  it("does not list Settings", () => {
    render(<AppSidebar bookmarkCount={0} />)
    expect(screen.queryByRole("link", { name: "Settings" })).toBeNull()
  })
})

describe("issue 116: collapsed contents", () => {
  it("keeps Arguments and Bookmarks named by aria-label, with a title tooltip and no visible text", () => {
    render(<AppSidebar bookmarkCount={7} />)
    fireEvent.click(toggle())
    for (const name of ["Arguments", "Bookmarks"]) {
      const link = screen.getByRole("link", { name })
      expect(link.getAttribute("aria-label")).toBe(name)
      expect(link.getAttribute("title")).toBe(name)
      expect(link.textContent).toBe("")
    }
    expect(screen.queryByText("WORKSPACE")).toBeNull()
    expect(screen.queryByText("Account")).toBeNull()
  })

  it("shows the product mark, not the wordmark", () => {
    render(<AppSidebar bookmarkCount={0} />)
    fireEvent.click(toggle())
    expect(screen.queryByAltText("Citations Needed")).toBeNull()
    expect(screen.getByAltText("Citations Needed mark")).toBeTruthy()
    expect(screen.getByRole("link", { name: "Citations Needed" }).getAttribute("href")).toBe("/arguments")
  })

  it("has the Expand sidebar toggle and the avatar-only account control", () => {
    render(<AppSidebar bookmarkCount={0} />)
    fireEvent.click(toggle())
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "Account menu" }).textContent).toBe("")
  })

  it("keeps the selected wash on the current destination", () => {
    render(<AppSidebar bookmarkCount={0} current="arguments" />)
    fireEvent.click(toggle())
    expectTokens(screen.getByRole("link", { name: "Arguments" }), ["bg-parchment-selected-wash"])
  })
})

describe("issue 116: current destination", () => {
  it("Arguments carries the selected wash, bold accent ink and aria-current on the Arguments route", () => {
    render(<AppSidebar bookmarkCount={2} current="arguments" />)
    const arguments_ = screen.getByRole("link", { name: "Arguments" })
    expectTokens(arguments_, ["bg-parchment-selected-wash", "font-bold", "text-parchment-accent"])
    expect(arguments_.getAttribute("aria-current")).toBe("page")
    const bookmarks = screen.getByRole("link", { name: /Bookmarks/ })
    expect(bookmarks.getAttribute("aria-current")).toBeNull()
    expectTokens(bookmarks, ["font-medium", "text-parchment-ink"])
    expectTokens(bookmarks.querySelector("svg") as SVGElement, ["text-parchment-muted-ink"])
    expect(classTokens(bookmarks)).not.toContain("bg-parchment-selected-wash")
  })

  it("Bookmarks carries the selected wash and aria-current on the Bookmarks route", () => {
    render(<AppSidebar bookmarkCount={2} current="bookmarks" />)
    const bookmarks = screen.getByRole("link", { name: /Bookmarks/ })
    expectTokens(bookmarks, ["bg-parchment-selected-wash"])
    expect(bookmarks.getAttribute("aria-current")).toBe("page")
    expect(screen.getByRole("link", { name: "Arguments" }).getAttribute("aria-current")).toBeNull()
  })

  it("marks no destination current when the route has none", () => {
    render(<AppSidebar bookmarkCount={2} />)
    for (const link of screen.getAllByRole("link")) expect(link.getAttribute("aria-current")).toBeNull()
  })

  it("calls onNavigate with the href when a destination is chosen", () => {
    const onNavigate = vi.fn()
    render(<AppSidebar bookmarkCount={2} onNavigate={onNavigate} />)
    fireEvent.click(screen.getByRole("link", { name: /Bookmarks/ }))
    expect(onNavigate).toHaveBeenCalledWith("/bookmarks")
  })
})

describe("issue 201: sizes and colours from the pen", () => {
  it("draws the wordmark at 182 x 29", () => {
    render(<AppSidebar bookmarkCount={0} />)
    const img = screen.getByAltText("Citations Needed")
    expect([img.getAttribute("width"), img.getAttribute("height")]).toEqual(["182", "29"])
  })

  it("has 18px icons, 6px between links and an 8px footer gap", () => {
    render(<AppSidebar bookmarkCount={2} />)
    const nav = screen.getByRole("navigation", { name: "Main" })
    expectTokens(nav, ["gap-1.5"])
    const button = toggle()
    for (const el of [...within(nav).getAllByRole("link"), button]) {
      expectTokens(el.querySelector("svg") as SVGElement, ["size-[18px]"])
    }
    expectTokens(button.parentElement as HTMLElement, ["gap-2"])
  })

  it("shows the saved count as plain muted text", () => {
    render(<AppSidebar bookmarkCount={7} />)
    const count = screen.getByText("7")
    expectTokens(count, ["text-parchment-muted-ink"])
    expect(count.className).not.toMatch(/bg-|rounded|px-|py-/)
  })

  it("hides the saved count at zero", () => {
    render(<AppSidebar bookmarkCount={0} />)
    expect(screen.getByRole("link", { name: "Bookmarks" }).textContent).toBe("Bookmarks")
  })

  it("has a 40px account avatar, a 13px label and no side padding", () => {
    render(<AppSidebar bookmarkCount={0} />)
    const account = screen.getByRole("button", { name: "Account menu" })
    expectTokens(account, ["text-[13px]"])
    expect(account.className).not.toMatch(/(^| )px-/)
    expectTokens(account.querySelector("span") as HTMLElement, ["size-10"])
  })
})

describe("sidebar type sizes", () => {
  it("destination links are 13px: bold when current, medium otherwise", () => {
    render(<AppSidebar bookmarkCount={2} current="arguments" />)
    const [current, other] = within(screen.getByRole("navigation", { name: "Main" })).getAllByRole("link")
    expectTokens(current, ["text-[13px]", "font-bold"])
    expect(classTokens(current)).not.toContain("text-[14px]")
    expectTokens(other, ["text-[13px]", "font-medium"])
    expect(classTokens(other)).not.toContain("text-[14px]")
  })

  it("the Collapse sidebar toggle is 12px medium", () => {
    render(<AppSidebar bookmarkCount={0} />)
    const button = screen.getByRole("button", { name: "Collapse sidebar" })
    expectTokens(button, ["text-[12px]", "font-medium"])
    expect(classTokens(button)).not.toContain("text-[14px]")
  })
})

describe("issue 116: account control", () => {
  it("opens the account menu with Model settings to /settings, User preferences disabled and Coming later", () => {
    render(<AppSidebar bookmarkCount={0} />)
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }))
    const modelSettings = screen.getByRole("menuitem", { name: /Model settings/ })
    expect(modelSettings.getAttribute("href")).toBe("/settings")
    const preferences = screen.getByRole("menuitem", { name: /User preferences/ })
    expect(preferences.getAttribute("aria-disabled")).toBe("true")
    expect(preferences.textContent).toContain("Coming later")
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeTruthy()
  })

  it("calls onSignOut when Sign out is chosen", () => {
    const onSignOut = vi.fn()
    render(<AppSidebar bookmarkCount={0} onSignOut={onSignOut} />)
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }))
    fireEvent.click(screen.getByRole("menuitem", { name: "Sign out" }))
    expect(onSignOut).toHaveBeenCalled()
  })
})

describe("issue 151: animated width and persisted collapse", () => {
  afterEach(() => vi.restoreAllMocks())

  it("animates only the width, with the 300ms timing used by the reading pane", () => {
    render(<AppSidebar bookmarkCount={0} />)
    expectTokens(sidebar(), ["transition-[width]", "duration-300"])
    expect(classTokens(sidebar())).not.toContain("transition-all")
  })

  it("switches at once under reduced motion", () => {
    render(<AppSidebar bookmarkCount={0} />)
    expectTokens(sidebar(), ["motion-reduce:transition-none"])
  })

  it("stays a flex sibling, not absolute or fixed, so the content column reflows with it", () => {
    render(<AppSidebar bookmarkCount={0} />)
    expect(classTokens(sidebar())).not.toContain("absolute")
    expect(classTokens(sidebar())).not.toContain("fixed")
  })

  it("restores collapsed after a collapse and a remount, which is a reload", () => {
    const first = render(<AppSidebar bookmarkCount={0} />)
    fireEvent.click(toggle())
    first.unmount()
    render(<AppSidebar bookmarkCount={0} />)
    expectTokens(sidebar(), ["w-[72px]"])
    expect(screen.getByRole("button", { name: "Expand sidebar" }).getAttribute("aria-expanded")).toBe("false")
  })

  it("restores expanded after an expand and a remount", () => {
    const first = render(<AppSidebar bookmarkCount={0} />)
    fireEvent.click(toggle())
    fireEvent.click(toggle())
    first.unmount()
    render(<AppSidebar bookmarkCount={0} />)
    expectTokens(sidebar(), ["w-[248px]"])
  })

  it("stores the state under the single key citations-needed.sidebar as collapsed", () => {
    render(<AppSidebar bookmarkCount={0} />)
    fireEvent.click(toggle())
    expect(localStorage.length).toBe(1)
    expect(localStorage.getItem("citations-needed.sidebar")).toBe("collapsed")
  })

  it("renders expanded for an invalid stored value", () => {
    localStorage.setItem("citations-needed.sidebar", "bogus")
    render(<AppSidebar bookmarkCount={0} />)
    expectTokens(sidebar(), ["w-[248px]"])
    expect(screen.getByRole("button", { name: "Collapse sidebar" }).getAttribute("aria-expanded")).toBe("true")
  })

  it("renders expanded and does not throw when localStorage throws on read", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage disabled")
    })
    expect(() => render(<AppSidebar bookmarkCount={0} />)).not.toThrow()
    expectTokens(sidebar(), ["w-[248px]"])
  })

  it("lets defaultCollapsed={false} win over a stored collapsed value", () => {
    localStorage.setItem("citations-needed.sidebar", "collapsed")
    render(<AppSidebar bookmarkCount={0} defaultCollapsed={false} />)
    expectTokens(sidebar(), ["w-[248px]"])
  })

  it("lets defaultCollapsed={true} win over a stored expanded value", () => {
    localStorage.setItem("citations-needed.sidebar", "expanded")
    render(<AppSidebar bookmarkCount={0} defaultCollapsed={true} />)
    expectTokens(sidebar(), ["w-[72px]"])
  })

  it("writes nothing to storage when defaultCollapsed is set, even when toggled", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem")
    render(<AppSidebar bookmarkCount={0} defaultCollapsed={true} />)
    fireEvent.click(toggle())
    expectTokens(sidebar(), ["w-[248px]"])
    expect(setItem).not.toHaveBeenCalled()
    expect(localStorage.length).toBe(0)
  })
})
