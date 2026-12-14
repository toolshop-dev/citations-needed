import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, waitFor } from "@testing-library/react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "@/App"
import { BOOKMARK_ROWS } from "@/test/api-fixtures"
import { json, stubApi } from "@/test/fake-api"

// Pen: the desktop frames are 1240 wide (Arguments · List · Desktop s7AAOs, Argument · Reading results · Desktop A4jsw5,
// Bookmarks xiPHw, Settings P0QAMy). The phone frames (XfrS4, cmY77, BCwSg, PMhbh, AgZew) pad the content area 20 at the
// sides and 36 at the bottom, in every case.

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

describe("pen: shell content width", () => {
  it("caps the shell at the pen's 1240 px desktop width, not the old 900 px", async () => {
    const main = await renderSettledShell("#/arguments")
    expect(classTokens(main)).toContain("max-w-[1240px]")
    expect(classTokens(main)).not.toContain("max-w-[900px]")
  })

  it("counts the side padding outside the 1240 px width, so the split content box is 1240 px", async () => {
    const main = await renderSettledShell("#/arguments")
    expect(classTokens(main)).toContain("box-content")
  })
})
