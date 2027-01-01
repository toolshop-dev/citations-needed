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

  // The pen's Input text is 64 px on phone and 84 px on desktop (pen zu26O, F0fcCu); the build's minimum is the same.
  it("has a 64 px minimum on phone and 84 px from md", () => {
    render(<ArgumentComposer onSubmit={vi.fn()} />)
    const cls = classTokens(screen.getByRole("textbox"))
    expect(cls).toEqual(expect.arrayContaining(["min-h-[64px]", "md:min-h-[84px]"]))
    expect(cls).not.toContain("min-h-11")
  })
})

describe("pen: the composer's gap below the card is 12 px on desktop, 10 px on phone", () => {
  it("gives the wrapper a 10 px gap on phone and 12 px from md", () => {
    const { container } = render(<ArgumentComposer onSubmit={vi.fn()} />)
    const wrapper = container.querySelector('[data-slot="argument-composer"]')!.parentElement!
    expect(classTokens(wrapper)).toEqual(expect.arrayContaining(["gap-[10px]", "md:gap-3"]))
  })
})

const expectTokens = (el: Element, tokens: string[]) => {
  for (const t of tokens) expect(classTokens(el), `missing ${t}`).toContain(t)
}

// round 2 interaction states: composer (pen node 11 / Composer interaction states)
describe("R2-6 composer focus: the input container takes the ring, not the textarea", () => {
  it("draws an accent ring inside the container on focus-within", () => {
    render(<ArgumentComposer onSubmit={vi.fn()} />)
    expectTokens(composerContainer(), [
      "focus-within:border-parchment-accent",
      "focus-within:ring-1",
      "focus-within:ring-inset",
      "focus-within:ring-parchment-accent",
    ])
  })
})

describe("R2-7 composer error: only the message is destructive; the card keeps its rule border (pen zu26O)", () => {
  it("sets data-invalid on the container only while an error shows, and does not recolour its border", () => {
    render(<ArgumentComposer onSubmit={vi.fn()} />)
    expect(composerContainer().getAttribute("data-invalid")).toBeNull()
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" })
    expect(composerContainer().getAttribute("data-invalid")).toBe("true")
    expectTokens(composerContainer(), ["border-parchment-rule"])
    expect(classTokens(composerContainer())).not.toContain("data-[invalid=true]:border-parchment-destructive-ink")
  })

  it("clears data-invalid once the text changes", () => {
    render(<ArgumentComposer onSubmit={vi.fn()} />)
    const box = screen.getByRole("textbox")
    fireEvent.keyDown(box, { key: "Enter" })
    fireEvent.change(box, { target: { value: "x" } })
    expect(composerContainer().getAttribute("data-invalid")).toBeNull()
  })

  it("shows the message at 13px in the destructive ink, outside the container", () => {
    render(<ArgumentComposer onSubmit={vi.fn()} />)
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" })
    const message = screen.getByRole("alert")
    expectTokens(message, ["text-[13px]", "text-parchment-destructive-ink"])
    expect(classTokens(message)).not.toContain("text-xs")
    expect(composerContainer().contains(message)).toBe(false)
  })
})

describe("R2-8 textarea draws no ring of its own", () => {
  it("overrides the shared aria-invalid border and ring, and keeps the focus ring off", () => {
    render(<ArgumentComposer onSubmit={vi.fn()} />)
    const cls = classTokens(screen.getByRole("textbox"))
    for (const token of ["aria-invalid:ring-0", "aria-invalid:border-0", "focus-visible:ring-0"]) {
      expect(cls, `missing ${token}`).toContain(token)
    }
    expect(cls).not.toContain("aria-invalid:ring-3")
  })
})

describe("click targets: the whole composer focuses the text", () => {
  it("clicking the card padding focuses the textarea", () => {
    const { container } = render(<ArgumentComposer onSubmit={vi.fn()} />)
    const card = container.querySelector('[data-slot="argument-composer"]') as HTMLElement
    fireEvent.click(card)
    expect(document.activeElement).toBe(screen.getByRole("textbox"))
  })

  it("clicking empty space beside the submit button focuses the textarea", () => {
    const { container } = render(<ArgumentComposer onSubmit={vi.fn()} />)
    const actions = container.querySelector('[data-slot="composer-actions"]') as HTMLElement
    fireEvent.click(actions)
    expect(document.activeElement).toBe(screen.getByRole("textbox"))
  })

  it("the card shows a text cursor", () => {
    const { container } = render(<ArgumentComposer onSubmit={vi.fn()} />)
    const card = container.querySelector('[data-slot="argument-composer"]') as HTMLElement
    expect(card.className).toContain("cursor-text")
  })

  it("clicking the submit button does not steal focus into the textarea", () => {
    const onSubmit = vi.fn()
    render(<ArgumentComposer onSubmit={onSubmit} />)
    const box = screen.getByRole("textbox")
    fireEvent.change(box, { target: { value: "Some text" } })
    box.blur()
    fireEvent.click(screen.getByRole("button", { name: "Structure argument" }))
    expect(onSubmit).toHaveBeenCalledWith("Some text")
    expect(document.activeElement).not.toBe(box)
  })
})

describe("click targets: a drag-selection in the text survives the card click", () => {
  it("a click on the card keeps the text selection a drag made", () => {
    const { container } = render(<ArgumentComposer onSubmit={vi.fn()} />)
    const card = container.querySelector('[data-slot="argument-composer"]') as HTMLElement
    const box = screen.getByRole("textbox") as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: "Cities should charge drivers" } })
    box.setSelectionRange(0, 6)
    fireEvent.click(card)
    expect(box.selectionStart).toBe(0)
    expect(box.selectionEnd).toBe(6)
  })
})
