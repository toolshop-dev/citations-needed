import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { CollapsibleSection } from "@/components/design/collapsible-section"

afterEach(() => cleanup())

describe("CollapsibleSection default trigger", () => {
  it("keeps the default 14 px semibold trigger with a chevron for other callers", () => {
    render(<CollapsibleSection title="Details">Body</CollapsibleSection>)
    const trigger = screen.getByRole("button", { name: "Details" })
    expect(trigger.className).toContain("text-sm")
    expect(trigger.className).not.toContain("text-[13px]")
    expect(trigger.querySelector("svg")).not.toBeNull()
  })
})
