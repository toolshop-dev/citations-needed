import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { shortDate } from "@/lib/format"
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
    <section aria-label="Notes" className="flex flex-col gap-[10px]">
      {ordered.length === 0 ? (
        <p className="text-sm text-parchment-muted-ink">No notes yet.</p>
      ) : (
        <ul className="flex flex-col gap-[10px]">
          {ordered.map((note) => (
            <li key={note.id} className="flex flex-col gap-[10px]">
              <p className="text-sm leading-[1.44] break-words text-parchment-ink">{note.text}</p>
              <div className="flex items-center justify-between gap-2">
                <time dateTime={note.savedAt} className="text-xs text-parchment-muted-ink">
                  {shortDate(note.savedAt)}
                </time>
                <Button variant="ghost" className="text-parchment-accent" onClick={() => onDeleteNote(note.id)}>
                  Delete note
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Input
        aria-label="Note"
        placeholder="Write a note…"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        className="h-9 w-full rounded-[5px] border-parchment-rule bg-parchment-sheet px-3 text-[13px]"
      />
      <Button variant="outline" className="self-start rounded-[5px] border-parchment-rule bg-parchment-sheet text-parchment-accent" onClick={add}>
        Add note
      </Button>
    </section>
  )
}
