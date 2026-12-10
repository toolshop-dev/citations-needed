import { readFileSync } from "node:fs"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ArgumentComposer, COMPOSER_PLACEHOLDER } from "@/components/design/argument-composer"

afterEach(() => cleanup())

const submitButton = () => screen.getByRole("button", { name: "Structure argument" }) as HTMLButtonElement

describe("criterion 3: ArgumentComposer", () => {
  it("is empty by default: placeholder shown and submit disabled", () => {
    render(<ArgumentComposer onSubmit={vi.fn()} />)
    expect(screen.getByPlaceholderText(COMPOSER_PLACEHOLDER)).toBeTruthy()
    expect(submitButton().disabled).toBe(true)
  })

  it("Enter with an empty value shows the alert and does not submit", () => {
    const onSubmit = vi.fn()
    render(<ArgumentComposer onSubmit={onSubmit} />)
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" })
    expect(screen.getByRole("alert").textContent).toBe("Write something first.")
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it("Enter with text calls onSubmit with the text", () => {
    const onSubmit = vi.fn()
    render(<ArgumentComposer onSubmit={onSubmit} />)
    const box = screen.getByRole("textbox")
    fireEvent.change(box, { target: { value: "Cities should build more housing" } })
    expect(submitButton().disabled).toBe(false)
    fireEvent.keyDown(box, { key: "Enter" })
    expect(onSubmit).toHaveBeenCalledWith("Cities should build more housing")
  })

  it("Enter during IME composition does not submit", () => {
    const onSubmit = vi.fn()
    render(<ArgumentComposer onSubmit={onSubmit} />)
    const box = screen.getByRole("textbox")
    fireEvent.change(box, { target: { value: "Some text" } })
    fireEvent.keyDown(box, { key: "Enter", isComposing: true })
    fireEvent.keyDown(box, { key: "Enter", keyCode: 229 })
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it("Shift+Enter does not submit", () => {
    const onSubmit = vi.fn()
    render(<ArgumentComposer onSubmit={onSubmit} />)
    const box = screen.getByRole("textbox")
    fireEvent.change(box, { target: { value: "Some text" } })
    fireEvent.keyDown(box, { key: "Enter", shiftKey: true })
    expect(onSubmit).not.toHaveBeenCalled()
  })
})

describe("criterion 9: composer copy and helper", () => {
  const source = readFileSync(`${process.cwd()}/src/components/design/argument-composer.tsx`, "utf8")

  it("uses the placeholder Write your argument…", () => {
    render(<ArgumentComposer onSubmit={vi.fn()} />)
    expect(screen.getByPlaceholderText("Write your argument…")).toBeTruthy()
  })

  it("renders the helper under the textarea in 14 px muted ink", () => {
    render(<ArgumentComposer onSubmit={vi.fn()} />)
    const box = screen.getByRole("textbox")
    const helper = screen.getByText("Paste or describe an argument. Rough is fine.")
    expect(box.compareDocumentPosition(helper) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(helper.className).toContain("text-[14px]")
    expect(helper.className).toContain("text-parchment-muted-ink")
  })

  it("no longer contains the Ramble if you like copy", () => {
    expect(source).not.toContain("Ramble if you like")
  })
})
