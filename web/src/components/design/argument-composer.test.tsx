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

const composerContainer = () => document.querySelector('[data-slot="argument-composer"]') as HTMLElement
const actionsRow = () => document.querySelector('[data-slot="composer-actions"]') as HTMLElement
const classTokens = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean)

describe("pen parity 1: actions row sits under the textarea inside the composer", () => {
  it("puts the submit button in a composer-actions row that is a child of argument-composer", () => {
    render(<ArgumentComposer onSubmit={vi.fn()} />)
    expect(composerContainer()).not.toBeNull()
    expect(actionsRow()).not.toBeNull()
    expect(actionsRow().parentElement).toBe(composerContainer())
    expect(submitButton().parentElement).toBe(actionsRow())
  })

  it("keeps the textarea out of the actions row", () => {
    render(<ArgumentComposer onSubmit={vi.fn()} />)
    expect(actionsRow().contains(screen.getByRole("textbox"))).toBe(false)
    expect(composerContainer().contains(screen.getByRole("textbox"))).toBe(true)
  })
})

describe("pen parity 2: actions row aligns to the end", () => {
  it("has justify-end on the composer-actions row", () => {
    render(<ArgumentComposer onSubmit={vi.fn()} />)
    expect(classTokens(actionsRow())).toContain("justify-end")
  })
})

describe("pen parity 3: composer frame", () => {
  it("uses the parchment sheet, rule border, 7px radius, 12px gap and 16/16/12/16 padding", () => {
    render(<ArgumentComposer onSubmit={vi.fn()} />)
    const cls = classTokens(composerContainer())
    for (const token of [
      "border-parchment-rule",
      "bg-parchment-sheet",
      "rounded-[7px]",
      "gap-3",
      "px-4",
      "pt-4",
      "pb-3",
    ]) {
      expect(cls, `missing ${token}`).toContain(token)
    }
  })
})

describe("pen parity 4: textarea matches the pen text style", () => {
  const textareaClass = () => classTokens(screen.getByRole("textbox"))

  it("has the pen colours, no border or ring, and 16px text at every width", () => {
    render(<ArgumentComposer onSubmit={vi.fn()} />)
    for (const token of [
      "resize-none",
      "bg-transparent",
      "dark:bg-transparent",
      "border-0",
      "focus-visible:ring-0",
      "focus-visible:border-0",
      "md:text-base",
      "text-base",
      "text-parchment-ink",
    ]) {
      expect(textareaClass(), `missing ${token}`).toContain(token)
    }
  })

  it("drops the shared textarea's input fill, ring and 14px desktop text", () => {
    render(<ArgumentComposer onSubmit={vi.fn()} />)
    expect(textareaClass()).not.toContain("dark:bg-input/30")
    expect(textareaClass()).not.toContain("focus-visible:ring-3")
    expect(textareaClass()).not.toContain("md:text-sm")
  })
})

describe("pen parity 5: textarea grows with its text", () => {
  it("uses field-sizing-content, no fixed height, and keeps max-h-48", () => {
    render(<ArgumentComposer onSubmit={vi.fn()} />)
    const cls = classTokens(screen.getByRole("textbox"))
    expect(cls).toContain("field-sizing-content")
    expect(cls.filter((t) => /(^|:)h-/.test(t))).toEqual([])
    expect(cls).toContain("max-h-48")
  })
})
