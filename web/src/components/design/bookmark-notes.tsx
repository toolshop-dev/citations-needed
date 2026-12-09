import { useState } from "react"
import { Trash2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { Note } from "@/types/bookmarks"

type BookmarkNotesProps = {
  notes: Note[]
  onAddNote: (text: string) => void
  onDeleteNote: (id: string) => void
}

export function BookmarkNotes({ notes, onAddNote, onDeleteNote }: BookmarkNotesProps) {
  const [draft, setDraft] = useState("")
  const ordered = [...notes].sort((a, b) => b.savedAt.localeCompare(a.savedAt))

  const add = () => {
    const text = draft.trim()
    if (!text) return
    onAddNote(text)
    setDraft("")
  }

  return (
    <section aria-label="Notes" className="flex flex-col gap-2">
      {ordered.length === 0 ? (
        <p className="text-sm text-parchment-muted-ink">No notes yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {ordered.map((note) => (
            <li
              key={note.id}
              className="flex items-start justify-between gap-2 rounded-[var(--radius)] border border-border bg-card px-3 py-2 text-sm text-parchment-accent"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-xs text-parchment-muted-ink">{note.savedAt.slice(0, 10)}</span>
                <span className="break-words">{note.text}</span>
              </span>
              <Button
                variant="ghost"
                className="size-8 p-0"
                aria-label="Delete note"
                onClick={() => onDeleteNote(note.id)}
              >
                <Trash2Icon className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-2">
        <Input
          aria-label="Note"
          placeholder="Write a note…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className="flex-1 bg-card text-[13px]"
        />
        <Button variant="outline" onClick={add}>
          Add note
        </Button>
      </div>
    </section>
  )
}
