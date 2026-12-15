import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, waitFor } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { BOOKMARK_ROWS } from "@/test/api-fixtures"
import { json, stubApi } from "@/test/fake-api"

// Pen: the Desktop Layout frames are 1440 wide, each with the Desktop sidebar (248 expanded, 72 collapsed). The shell has
// no max width on desktop: it takes the content column beside the sidebar. The phone frames (XfrS4, cmY77, BCwSg, PMhbh,
// AgZew) pad the content area 20 at the sides and 36 at the bottom, in every case.

afterEach(() => {
  cleanup()
  window.location.hash = ""
})

function renderShell(hash: string) {
  window.location.hash = hash
  stubApi({
    "GET /api/bookmarks": () => json(BOOKMARK_ROWS),
    "GET /api/session": () => json({ status: "ok" }),
    "GET /api/arguments": () => json([]),
    "GET /api/settings": () => json({}),
  })
  render(
    <TooltipProvider>
      <App />
    </TooltipProvider>,
  )
  return document.querySelector("main") as HTMLElement
}

// The shell renders once the session check has settled.
async function renderSettledShell(hash: string) {
  renderShell(hash)
  return waitFor(() => {
    const main = document.querySelector("main")
    expect(main?.firstElementChild).toBeTruthy()
    return main as HTMLElement
  })
}

const classTokens = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)

describe("pen: shell content width follows the sidebar, with no 1240 cap", () => {
  it("has no max width on desktop, so the shell fills the content column", async () => {
    const main = await renderSettledShell("#/arguments")
    expect(classTokens(main).some((token) => token.startsWith("max-w-"))).toBe(false)
    expect(classTokens(main)).not.toContain("max-w-[1240px]")
  })

  it("sets no fixed width on the shell, on desktop or phone", async () => {
    const main = await renderSettledShell("#/arguments")
    expect(classTokens(main).some((token) => /^(md:|max-md:)?w-\[/.test(token))).toBe(false)
  })
})
