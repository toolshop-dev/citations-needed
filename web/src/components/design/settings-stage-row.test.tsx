import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { SettingsStageRow } from "@/components/design/settings-stage-row"

afterEach(() => cleanup())

const modelOptions = [
  { value: "model-a", label: "Model A" },
  { value: "model-b", label: "Model B" },
]

const props = (overrides: Record<string, unknown> = {}) => ({
  variant: "phone" as const,
  number: "01",
  stage: "Structuring",
  model: "model-a",
  modelOptions,
  effort: "low" as const,
  onModelChange: vi.fn(),
  onEffortChange: vi.fn(),
  ...overrides,
})

describe("criterion 12: numbered stage eyebrows", () => {
  it.each([
    ["01", "Structuring"],
    ["02", "Search planning"],
    ["03", "Selection (reads abstracts)"],
  ])("renders the eyebrow %s %s", (number, stage) => {
    render(<SettingsStageRow {...props({ number, stage })} />)
    expect(screen.getByRole("heading", { name: `${number} ${stage}` })).toBeTruthy()
  })
})

describe("criterion 12: Model and Effort share a row on phone", () => {
  it("keeps Model and Effort in one row at phone width", () => {
    render(<SettingsStageRow {...props({ variant: "phone" })} />)
    const model = screen.getByRole("combobox", { name: "Model" })
    const effort = screen.getByRole("combobox", { name: "Effort" })
    let row: HTMLElement | null = model.parentElement
    while (row && !row.contains(effort)) row = row.parentElement
    expect(row).not.toBeNull()
    expect(row!.className).toMatch(/grid-cols-2|flex-row/)
  })
})

describe("pen: stage number and name are separate", () => {
  it("renders the number as an 11px bold accent eyebrow", () => {
    render(<SettingsStageRow {...props({ number: "01", stage: "Structuring" })} />)
    const number = screen.getByText("01")
    expect(number.className).toContain("text-[11px]")
    expect(number.className).toContain("font-bold")
    expect(number.className).toContain("text-parchment-accent")
    expect(number.className).toContain("font-sans")
  })

  it("renders the stage name as 16px semibold ink, apart from the number", () => {
    render(<SettingsStageRow {...props({ number: "02", stage: "Search planning" })} />)
    const name = screen.getByText("Search planning")
    expect(name.tagName).not.toBe("H3")
    expect(name.className).toContain("text-base")
    expect(name.className).toContain("font-semibold")
    expect(name.className).toContain("text-parchment-ink")
    expect(name.className).toContain("font-sans")
    expect(screen.getByText("02").contains(name)).toBe(false)
  })
})
