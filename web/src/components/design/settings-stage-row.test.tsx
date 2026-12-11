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
