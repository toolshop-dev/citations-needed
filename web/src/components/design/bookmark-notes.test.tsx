import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { BookmarkNotes } from "@/components/design/bookmark-notes"

afterEach(() => cleanup())

const notes = [{ id: "n1", text: "Check the pilot sites.", savedAt: "2026-11-03T09:12:00Z" }]

describe("BookmarkNotes delete action", () => {
  it("uses a Delete note text button with no trash icon", () => {
    const onDeleteNote = vi.fn()
    render(<BookmarkNotes notes={notes} onAddNote={vi.fn()} onDeleteNote={onDeleteNote} />)
    const button = screen.getByRole("button", { name: "Delete note" })
    expect(button.textContent).toBe("Delete note")
    expect(button.querySelector("svg")).toBeNull()
    fireEvent.click(button)
    expect(onDeleteNote).toHaveBeenCalledWith("n1")
  })
})

describe("BookmarkNotes note text", () => {
  it("sets the note body in 14 px ink", () => {
    render(<BookmarkNotes notes={notes} onAddNote={vi.fn()} onDeleteNote={vi.fn()} />)
    const body = screen.getByText("Check the pilot sites.")
    expect(body.className).toContain("text-sm")
    expect(body.className).toContain("text-parchment-ink")
  })
})
