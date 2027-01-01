import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, waitFor } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { BOOKMARK_ROWS } from "@/test/api-fixtures"
import { json, stubApi } from "@/test/fake-api"

// Pen phone content areas: XfrS4 [28,20,36,20], cmY77 [24,20,36,20], BCwSg [24,20,36,20], PMhbh agapl [20,20,36,20],
// AgZew d875G4 [20,20,36,20]. The sides (20) and the bottom (36) are the same on every phone frame, so the shared shell
// takes those. Pages with a masthead pad their own sides instead (issue 200, desktop-columns-pen.test.tsx). The top (20 to 28) and the gap between blocks (16 to 22) differ by page and are not set on the shell.

afterEach(() => {
  cleanup()
  window.location.hash = ""
})

const classTokens = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)

describe("pen: shell padding (phone content area)", () => {
  it("pads the shell 20 px at the sides and 36 px at the bottom, as every phone frame does", async () => {
    window.location.hash = "#/bookmarks"
    stubApi({
      "GET /api/bookmarks": () => json(BOOKMARK_ROWS),
      "GET /api/session": () => json({ status: "ok" }),
      "GET /api/arguments": () => json([]),
    })
    render(
      <TooltipProvider>
        <App />
      </TooltipProvider>,
    )
    await waitFor(() => expect(document.querySelector("main")?.firstElementChild).toBeTruthy())
    const tokens = classTokens(document.querySelector("main") as HTMLElement)
    expect(tokens).toEqual(expect.arrayContaining(["max-md:px-5", "pb-9"]))
    expect(tokens).not.toContain("px-4")
  })
})
