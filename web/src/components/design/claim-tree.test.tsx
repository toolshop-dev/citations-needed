import { useState } from "react"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ClaimTree } from "@/components/design/claim-tree"
import type { Claim } from "@/lib/claims"

afterEach(() => cleanup())

const claims: Claim[] = [
  { id: "a", text: "Claim A", evidence: "statistic" },
  { id: "a1", text: "Claim A1", evidence: "source" },
  { id: "b", text: "Claim B", evidence: "logic-gap" },
]

const rowFor = (text: string) => screen.getByText(text).closest('[data-slot="claim-row"]') as HTMLElement

describe("ClaimTree: one level", () => {
  it("renders every claim as a row at the same level, none inside another row", () => {
    const { container } = render(<ClaimTree claims={claims} />)
    const rows = [...container.querySelectorAll('[data-slot="claim-row"]')] as HTMLElement[]
    expect(rows).toHaveLength(3)
    for (const row of rows) expect(row.parentElement?.closest('[data-slot="claim-row"]')).toBeNull()
  })

  it("has no sub-claims control and no expand control", () => {
    const { container } = render(<ClaimTree claims={claims} />)
    expect(container.querySelector('[data-slot="collapsible-trigger"]')).toBeNull()
    expect(container.querySelector("[aria-expanded]")).toBeNull()
    expect(screen.queryByRole("button", { name: /sub-claim/ })).toBeNull()
  })

  it("marks the selected claim from the controlled prop", () => {
    render(<ClaimTree claims={claims} selectedClaimId="b" />)
    expect(rowFor("Claim B").getAttribute("data-state")).toBe("selected")
  })

  it("marks the searching claim from the controlled prop", () => {
    render(<ClaimTree claims={claims} searchingClaimId="b" />)
    expect(rowFor("Claim B").getAttribute("data-state")).toBe("searching")
  })

  it("calls onFindReading with the claim id, and does not change the selection itself", () => {
    const onFindReading = vi.fn()
    render(<ClaimTree claims={claims} onFindReading={onFindReading} />)
    fireEvent.click(within(rowFor("Claim B")).getByRole("button", { name: "Find reading →" }))
    expect(onFindReading).toHaveBeenCalledWith("b")
  })
})

describe("ClaimTree: the tree stays mounted when the reading pane opens", () => {
  function Host() {
    const [selected, setSelected] = useState<string | null>(null)
    return (
      <div>
        <ClaimTree claims={claims} selectedClaimId={selected} onFindReading={setSelected} />
        {selected && (
          <aside>
            <p>Reading pane for {selected}</p>
            <button onClick={() => setSelected(null)}>Close pane</button>
          </aside>
        )}
      </div>
    )
  }

  it("keeps the same tree node and every row across open and close", () => {
    const { container } = render(<Host />)
    const tree = container.querySelector('[data-slot="claim-tree"]')

    fireEvent.click(within(rowFor("Claim B")).getByRole("button", { name: "Find reading →" }))
    expect(screen.getByText("Reading pane for b")).toBeTruthy()
    expect(container.querySelector('[data-slot="claim-tree"]')).toBe(tree)
    expect(screen.getByText("Claim A1")).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "Close pane" }))
    expect(screen.queryByText("Reading pane for b")).toBeNull()
    expect(container.querySelector('[data-slot="claim-tree"]')).toBe(tree)
  })
})

describe("ClaimTree: duplicate ids", () => {
  it("renders both claims when two share an id, without a key warning", () => {
    const dupes: Claim[] = [
      { id: "d", text: "First top", evidence: "source" },
      { id: "d", text: "Second top", evidence: "source" },
    ]
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {})
    try {
      render(<ClaimTree claims={dupes} />)
      expect(screen.getByText("First top")).toBeTruthy()
      expect(screen.getByText("Second top")).toBeTruthy()
      const keyWarnings = errorSpy.mock.calls.filter((c) => String(c[0]).includes("key"))
      expect(keyWarnings).toEqual([])
    } finally {
      errorSpy.mockRestore()
    }
  })
})
