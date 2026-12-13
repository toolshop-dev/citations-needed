import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { SelectField } from "@/components/design/select-field"

afterEach(() => cleanup())

const options = [
  { value: "model-a", label: "Model A" },
  { value: "model-b", label: "Model B" },
  { value: "model-c", label: "Model C" },
]

describe("model list: current option is marked", () => {
  it("shows a check mark on the current option only when the list is open", () => {
    render(<SelectField label="Model" value="model-b" onValueChange={vi.fn()} options={options} />)
    fireEvent.click(screen.getByRole("combobox", { name: "Model" }))
    const current = screen.getByRole("option", { name: "Model B" })
    const others = [screen.getByRole("option", { name: "Model A" }), screen.getByRole("option", { name: "Model C" })]
    expect(current.querySelector("svg")).not.toBeNull()
    for (const other of others) expect(other.querySelector("svg")).toBeNull()
  })
})
