import { useState } from "react"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ClaimTree } from "@/components/design/claim-tree"
import type { Claim } from "@/lib/claims"

afterEach(() => cleanup())

const claims: Claim[] = [
  {
    id: "a",
    text: "Claim A",
    evidence: "statistic",
    subclaims: [
      { id: "a1", text: "Claim A1", evidence: "source", subclaims: [] },
      {
        id: "a2",
        text: "Claim A2",
        evidence: "counter",
        subclaims: [{ id: "a2a", text: "Claim A2a", evidence: "assumption", subclaims: [] }],
      },
    ],
  },
  { id: "b", text: "Claim B", evidence: "logic-gap", subclaims: [] },
]

const rowFor = (text: string) => screen.getByText(text).closest('[data-slot="claim-row"]') as HTMLElement
const triggerFor = (text: string) => rowFor(text).querySelector('[data-slot="collapsible-trigger"]') as HTMLElement

describe("criterion 7: ClaimTree expansion", () => {
  it("top-level claims with subclaims start open and nested claims start closed", () => {
    render(<ClaimTree claims={claims} />)
    expect(screen.getByText("Claim A1")).toBeTruthy()
    expect(screen.queryByText("Claim A2a")).toBeNull()
  })

  it("toggling a claim does not call onFindReading or change the selection", () => {
    const onFindReading = vi.fn()
    render(<ClaimTree claims={claims} selectedClaimId="b" onFindReading={onFindReading} />)

    fireEvent.click(triggerFor("Claim A"))
    expect(screen.queryByText("Claim A1")).toBeNull()
    fireEvent.click(triggerFor("Claim A"))
    expect(screen.getByText("Claim A1")).toBeTruthy()

    fireEvent.click(triggerFor("Claim A2"))
    expect(screen.getByText("Claim A2a")).toBeTruthy()

    expect(onFindReading).not.toHaveBeenCalled()
    expect(rowFor("Claim B").getAttribute("data-state")).toBe("selected")
  })

  it("marks the searching claim from the controlled prop", () => {
    render(<ClaimTree claims={claims} searchingClaimId="b" />)
    expect(rowFor("Claim B").getAttribute("data-state")).toBe("searching")
  })
})

describe("criterion 8: the tree stays mounted when the reading pane opens", () => {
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

  it("keeps the same tree node and the expanded nested claim across open and close", () => {
    const { container } = render(<Host />)
    const tree = container.querySelector('[data-slot="claim-tree"]')
    expect(tree).not.toBeNull()

    fireEvent.click(triggerFor("Claim A2"))
    expect(screen.getByText("Claim A2a")).toBeTruthy()

    fireEvent.click(within(rowFor("Claim B")).getByRole("button", { name: "Find reading" }))
    expect(screen.getByText("Reading pane for b")).toBeTruthy()
    expect(container.querySelector('[data-slot="claim-tree"]')).toBe(tree)
    expect(screen.getByText("Claim A2a")).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "Close pane" }))
    expect(screen.queryByText("Reading pane for b")).toBeNull()
    expect(container.querySelector('[data-slot="claim-tree"]')).toBe(tree)
    expect(screen.getByText("Claim A2a")).toBeTruthy()
  })
})

describe("ClaimTree: reveal and identity", () => {
  it("opens the ancestors of a selected claim so its row is in the DOM", () => {
    const onFindReading = vi.fn()
    render(<ClaimTree claims={claims} selectedClaimId="a2a" onFindReading={onFindReading} />)
    expect(screen.getByText("Claim A2a")).toBeTruthy()
    expect(rowFor("Claim A2a").getAttribute("data-state")).toBe("selected")
    expect(onFindReading).not.toHaveBeenCalled()
  })

  it("opens the ancestors of a searching claim so its row is in the DOM", () => {
    render(<ClaimTree claims={claims} searchingClaimId="a2a" />)
    expect(screen.getByText("Claim A2a")).toBeTruthy()
    expect(rowFor("Claim A2a").getAttribute("data-state")).toBe("searching")
  })

  it("expansion is per row when two claims share an id", () => {
    const dupes: Claim[] = [
      { id: "d", text: "First top", evidence: "source", subclaims: [{ id: "x", text: "First sub", evidence: "source", subclaims: [] }] },
      { id: "d", text: "Second top", evidence: "source", subclaims: [{ id: "y", text: "Second sub", evidence: "source", subclaims: [] }] },
    ]
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {})
    try {
      render(<ClaimTree claims={dupes} />)
      fireEvent.click(triggerFor("First top"))
      expect(screen.queryByText("First sub")).toBeNull()
      expect(screen.getByText("Second sub")).toBeTruthy()
      const keyWarnings = errorSpy.mock.calls.filter((c) => String(c[0]).includes("key"))
      expect(keyWarnings).toEqual([])
    } finally {
      errorSpy.mockRestore()
    }
  })
})

