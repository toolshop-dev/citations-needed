import { Files } from "lucide-react"
import { ArgumentsEmptyState } from "@/components/design/arguments-empty-state"
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { ArgumentsPage } from "@/pages/ArgumentsPage"
import { AllArgumentsPage } from "@/pages/AllArgumentsPage"
import { ARGUMENT_ROWS } from "@/test/api-fixtures"
import { json, stubApi } from "@/test/fake-api"

// Pen: the Arguments home and All arguments empty states (frames ybRpQ and y1aeYq, phone SUr0D).

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.location.hash = ""
})

const classTokens = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)
const ROW = ARGUMENT_ROWS[0]
const rowsOf = (n: number) => Array.from({ length: n }, (_, i) => ({ ...ROW, id: 100 + i, title: `Argument ${i + 1}` }))
const HOME_TITLE = "Nothing to revisit yet"
const HOME_GUIDANCE = "Submit your first argument above, and it’ll appear here."
const LIST_TITLE = "No arguments yet"
const LIST_GUIDANCE = "Start with a claim or a rough draft. Your arguments will appear here after you submit them."
const ACTION = "Start an argument"

const postCalls = (fetchMock: ReturnType<typeof stubApi>) =>
  fetchMock.mock.calls.filter(([url, init]) => String(url) === "/api/arguments" && (init as RequestInit)?.method === "POST")

describe("home empty state: copy and action", () => {
  it("shows the heading, guidance and a Start an argument button, and no old message", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<ArgumentsPage />)
    expect(await screen.findByRole("heading", { name: HOME_TITLE })).toBeTruthy()
    expect(screen.getByText(HOME_GUIDANCE)).toBeTruthy()
    expect(screen.getByRole("button", { name: ACTION })).toBeTruthy()
    expect(screen.queryByText("No arguments yet. Start by creating a new argument.")).toBeNull()
  })

  it("Start an argument moves focus to the composer textarea and posts nothing", async () => {
    const fetchMock = stubApi({ "GET /api/arguments": () => json([]) })
    render(<ArgumentsPage />)
    fireEvent.click(await screen.findByRole("button", { name: ACTION }))
    expect(document.activeElement).toBe(screen.getByRole("textbox"))
    expect(postCalls(fetchMock)).toHaveLength(0)
    expect(window.location.hash).toBe("")
  })

  it("the populated home still shows the first three rows and View all arguments, with no empty copy", async () => {
    stubApi({ "GET /api/arguments": () => json(rowsOf(4)) })
    render(<ArgumentsPage />)
    expect(await screen.findByText("Argument 3")).toBeTruthy()
    expect(screen.queryByText("Argument 4")).toBeNull()
    expect(screen.getByRole("link", { name: "View all arguments" })).toBeTruthy()
    expect(screen.queryByRole("heading", { name: HOME_TITLE })).toBeNull()
  })
})

describe("home empty state: pen type sizes and spacing", () => {
  it("the title is 21px Source Serif 4 at weight 500 and 1.08 leading, on desktop and phone alike", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<ArgumentsPage />)
    const title = await screen.findByRole("heading", { name: HOME_TITLE })
    expect(classTokens(title)).toEqual(
      expect.arrayContaining(["font-heading", "text-[21px]", "font-medium", "leading-[1.08]", "text-parchment-ink"]),
    )
    expect(classTokens(title).some((c) => c.startsWith("md:text-"))).toBe(false)
  })

  it("the guidance is 14px Inter at 1.5 leading in muted ink", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<ArgumentsPage />)
    const guidance = await screen.findByText(HOME_GUIDANCE)
    expect(classTokens(guidance)).toEqual(
      expect.arrayContaining(["font-sans", "text-[14px]", "leading-[1.5]", "text-parchment-muted-ink"]),
    )
  })

  it("the action is 13px semibold on the accent fill with 12px 16px padding and 5px radius", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<ArgumentsPage />)
    const action = await screen.findByRole("button", { name: ACTION })
    expect(classTokens(action)).toEqual(
      expect.arrayContaining(["px-4", "py-3", "rounded-[5px]", "bg-parchment-accent", "text-[13px]", "font-semibold", "text-parchment-sheet"]),
    )
  })

  it("the icon tile is 52 by 52 with the active wash and an 8px radius, holding a 23px accent icon", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    const { container } = render(<ArgumentsPage />)
    await screen.findByRole("heading", { name: HOME_TITLE })
    const tile = container.querySelector('[data-slot="empty-state-tile"]')!
    expect(classTokens(tile)).toEqual(
      expect.arrayContaining(["h-[52px]", "w-[52px]", "rounded-[8px]", "bg-parchment-active-wash"]),
    )
    const icon = tile.querySelector("svg")!
    expect(classTokens(icon)).toEqual(expect.arrayContaining(["size-[23px]", "text-parchment-accent"]))
  })

  it("the home block has a 14px gap", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    const { container } = render(<ArgumentsPage />)
    await screen.findByRole("heading", { name: HOME_TITLE })
    const root = container.querySelector('[data-slot="empty-state"]')!
    expect(classTokens(root)).toContain("gap-[14px]")
  })
})

describe("list empty state: copy and action", () => {
  it("shows the heading, guidance and a Start an argument link to #/arguments", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<AllArgumentsPage />)
    expect(await screen.findByRole("heading", { name: LIST_TITLE })).toBeTruthy()
    expect(screen.getByText(LIST_GUIDANCE)).toBeTruthy()
    const link = screen.getByRole("link", { name: ACTION })
    expect(link.getAttribute("href")).toBe("#/arguments")
    expect(screen.queryByText("No arguments yet. Start a new one from Arguments.")).toBeNull()
  })

  it("the populated list shows every argument and no empty heading", async () => {
    stubApi({ "GET /api/arguments": () => json(rowsOf(4)) })
    render(<AllArgumentsPage />)
    expect(await screen.findByText("Argument 4")).toBeTruthy()
    expect(screen.queryByRole("heading", { name: LIST_TITLE })).toBeNull()
    expect(screen.queryByRole("link", { name: ACTION })).toBeNull()
  })
})

describe("list empty state: pen type sizes and spacing", () => {
  it("the title is 27px below md and 30px from md up, in Source Serif 4 at 1.08 leading", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<AllArgumentsPage />)
    const title = await screen.findByRole("heading", { name: LIST_TITLE })
    expect(classTokens(title)).toEqual(
      expect.arrayContaining(["font-heading", "text-[27px]", "md:text-[30px]", "font-medium", "leading-[1.08]", "text-parchment-ink"]),
    )
  })

  it("the guidance is 14px Inter at 1.5 leading in muted ink", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<AllArgumentsPage />)
    const guidance = await screen.findByText(LIST_GUIDANCE)
    expect(classTokens(guidance)).toEqual(
      expect.arrayContaining(["font-sans", "text-[14px]", "leading-[1.5]", "text-parchment-muted-ink"]),
    )
  })

  it("the action uses the same 13px semibold accent treatment as the home", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    render(<AllArgumentsPage />)
    const action = await screen.findByRole("link", { name: ACTION })
    expect(classTokens(action)).toEqual(
      expect.arrayContaining(["px-4", "py-3", "rounded-[5px]", "bg-parchment-accent", "text-[13px]", "font-semibold", "text-parchment-sheet"]),
    )
  })

  it("the icon tile is 52 by 52 with the active wash, holding a 23px accent icon", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    const { container } = render(<AllArgumentsPage />)
    await screen.findByRole("heading", { name: LIST_TITLE })
    const tile = container.querySelector('[data-slot="empty-state-tile"]')!
    expect(classTokens(tile)).toEqual(
      expect.arrayContaining(["h-[52px]", "w-[52px]", "rounded-[8px]", "bg-parchment-active-wash"]),
    )
    expect(classTokens(tile.querySelector("svg")!)).toEqual(expect.arrayContaining(["size-[23px]", "text-parchment-accent"]))
  })

  it("the list content carries the pen's padding: 72px top, 40px sides and bottom on desktop; 42px top, 20px sides, 32px bottom on phone", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    const { container } = render(<AllArgumentsPage />)
    await screen.findByRole("heading", { name: LIST_TITLE })
    const content = container.querySelector('[data-slot="list-content"]')!
    expect(classTokens(content)).toEqual(
      expect.arrayContaining(["px-5", "pt-[42px]", "pb-8", "md:px-10", "md:pt-[72px]", "md:pb-10"]),
    )
  })

  it("the list block has a 14px gap", async () => {
    stubApi({ "GET /api/arguments": () => json([]) })
    const { container } = render(<AllArgumentsPage />)
    await screen.findByRole("heading", { name: LIST_TITLE })
    expect(classTokens(container.querySelector('[data-slot="empty-state"]')!)).toContain("gap-[14px]")
  })
})

describe("pen: the collection empty state is centred in a 440 px column (z5EUm); the home's is not", () => {
  const CENTRED = ["max-w-[440px]", "self-center", "items-center", "text-center"]
  const rootFor = (titleSize: "home" | "list") => {
    const { container } = render(
      <ArgumentsEmptyState icon={Files} title="t" guidance="g" action={{ label: "a" }} titleSize={titleSize} />,
    )
    return container.querySelector('[data-slot="empty-state"]')!
  }

  it("list", () => {
    expect(classTokens(rootFor("list"))).toEqual(expect.arrayContaining(CENTRED))
  })

  it("home", () => {
    const tokens = classTokens(rootFor("home"))
    for (const token of CENTRED) expect(tokens).not.toContain(token)
  })
})
