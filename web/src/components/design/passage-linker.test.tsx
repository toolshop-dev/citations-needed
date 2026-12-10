import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { PassageLinker } from "@/components/design/passage-linker"

afterEach(() => cleanup())

const CLAIMS = [
  { id: "1", text: "Coffee improves focus." },
  { id: "3", text: "Coffee is a drink." },
]

describe("PassageLinker", () => {
  it("keeps Link passage off until a claim is chosen, then links that claim", () => {
    const onLink = vi.fn()
    render(<PassageLinker quote="Coffee" claims={CLAIMS} onLink={onLink} onClear={() => {}} />)
    const link = screen.getByRole("button", { name: "Link passage" }) as HTMLButtonElement
    expect(link.disabled).toBe(true)
    fireEvent.change(screen.getByRole("combobox", { name: "Claim to link" }), { target: { value: "3" } })
    expect(link.disabled).toBe(false)
    fireEvent.click(link)
    expect(onLink).toHaveBeenCalledWith("3")
  })

  it("shows the selected passage and reports an error in an alert", () => {
    render(<PassageLinker quote="Coffee" claims={CLAIMS} error="Could not link this passage. Try again." onLink={() => {}} onClear={() => {}} />)
    expect(screen.getByText("Coffee")).toBeTruthy()
    expect(screen.getByRole("alert").textContent).toBe("Could not link this passage. Try again.")
  })

  it("clears the passage from the Clear button", () => {
    const onClear = vi.fn()
    render(<PassageLinker quote="Coffee" claims={CLAIMS} onLink={() => {}} onClear={onClear} />)
    fireEvent.click(screen.getByRole("button", { name: "Clear" }))
    expect(onClear).toHaveBeenCalled()
  })
})
