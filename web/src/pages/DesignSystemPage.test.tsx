import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { TooltipProvider } from "@/components/ui/tooltip"
import { DesignSystemPage } from "@/pages/DesignSystemPage"

afterEach(() => cleanup())

const renderPage = () =>
  render(
    <TooltipProvider>
      <DesignSystemPage />
    </TooltipProvider>,
  )

describe("criterion 11: DesignSystemPage sections", () => {
  it("has the new 04 / Arguments and 05 / Claim tree sections", () => {
    renderPage()
    const arguments04 = screen.getByRole("heading", { name: "04 / Arguments" }).closest("section") as HTMLElement
    expect(arguments04).toBeTruthy()
    expect(within(arguments04).getByText("Cities should build more housing")).toBeTruthy()
    expect(within(arguments04).getByPlaceholderText("Paste or describe an argument. Ramble if you like.")).toBeTruthy()

    const tree05 = screen.getByRole("heading", { name: "05 / Claim tree" }).closest("section") as HTMLElement
    expect(tree05.querySelector('[data-slot="claim-tree"]')).not.toBeNull()
  })

  it("shows the claim row states as flat rows, with no parent or nested sample", () => {
    renderPage()
    const tree05 = screen.getByRole("heading", { name: "05 / Claim tree" }).closest("section") as HTMLElement
    expect(within(tree05).queryByText("A sub-claim")).toBeNull()
    expect(within(tree05).queryByRole("button", { name: /sub-claim/ })).toBeNull()
    expect(tree05.querySelectorAll('[data-slot="claim-row"]').length).toBeGreaterThan(0)
    for (const row of tree05.querySelectorAll('[data-slot="claim-row"]')) {
      expect(row.parentElement?.closest('[data-slot="claim-row"]')).toBeNull()
    }
  })

  it("keeps the existing 01 and 02 sections", () => {
    renderPage()
    expect(screen.getByRole("heading", { name: "01 / Foundations" })).toBeTruthy()
    expect(screen.getByRole("heading", { name: "02 / Actions and forms" })).toBeTruthy()
  })
})
