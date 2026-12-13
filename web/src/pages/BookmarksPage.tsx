import { useEffect, useMemo, useState } from "react"
import { BookmarksView } from "@/components/design/bookmarks-view"
import type { ReadingStatus } from "@/components/design/reading-status"
import {
  addBookmarkNote,
  type BookmarkDetailRecord,
  type BookmarkRecord,
  deleteBookmark,
  deleteBookmarkNote,
  getArgument,
  getBookmark,
  linkSpan,
  setBookmarkStatus,
} from "@/lib/api"
import { STATUS_VALUE, toBookmark } from "@/lib/bookmark-view"
import { navigate } from "@/lib/router"
import type { ArgumentSpan } from "@/lib/spans"
import { usePhone } from "@/lib/use-media-query"

type Props = {
  id: string | null
  bookmarks: BookmarkRecord[]
  status: "loading" | "ready" | "error"
  onChanged: () => void
}

const ACTION_ERROR = "Could not save that change. Try again."

export function BookmarksPage({ id, bookmarks, status, onChanged }: Props) {
  const phone = usePhone()
  // The detail of the selected bookmark, with the id it was loaded for, and the passages of its argument.
  // Reloaded after each change.
  const [detail, setDetail] = useState<{ id: string; record: BookmarkDetailRecord; argumentSpans: ArgumentSpan[] } | null>(null)
  const [version, setVersion] = useState(0)
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    if (id === null) return
    let active = true
    getBookmark(id)
      .then(async (record) => {
        // A bookmark whose run is gone has no argument, so it has no passages to offer.
        const argumentSpans = record.argumentId === null ? [] : ((await getArgument(String(record.argumentId))).spans ?? [])
        if (active) setDetail({ id, record, argumentSpans })
      })
      .catch(() => {
        if (active) setActionError("Could not load this bookmark. Try again.")
      })
    return () => {
      active = false
    }
  }, [id, version])

  const reloadDetail = () => setVersion((v) => v + 1)

  const views = useMemo(
    () =>
      bookmarks.map((row) =>
        detail && detail.id === row.id ? toBookmark(detail.record, detail.record) : toBookmark(row),
      ),
    [bookmarks, detail],
  )

  // Runs one change, then reloads the detail and the list. A failure says so and reloads the detail from the server.
  const change = async (action: () => Promise<unknown>) => {
    setActionError(null)
    try {
      await action()
      reloadDetail()
      onChanged()
    } catch {
      // The optimistic value is replaced by the server's, so the controls never show a change that did not save.
      setActionError(ACTION_ERROR)
      reloadDetail()
    }
  }

  const changeStatus = (bookmarkId: string, next: ReadingStatus) => {
    // The control shows the new value at once; the reload then confirms it.
    setDetail((d) => (d && d.id === bookmarkId ? { ...d, record: { ...d.record, status: STATUS_VALUE[next] } } : d))
    void change(() => setBookmarkStatus(bookmarkId, STATUS_VALUE[next]))
  }

  const remove = async (bookmarkId: string) => {
    setActionError(null)
    try {
      await deleteBookmark(bookmarkId)
      navigate("/bookmarks")
      onChanged()
    } catch {
      setActionError("Could not remove the bookmark. Try again.")
    }
  }

  return (
    <section className="flex flex-col gap-4 pt-6 max-md:gap-5 md:mx-auto md:w-[1080px] md:max-w-[calc(100%-80px)]">
      <h1 className="font-heading text-[38px] text-parchment-ink md:text-[48px]">Bookmarks</h1>
      {status === "loading" ? <p className="text-sm text-parchment-muted-ink">Loading bookmarks…</p> : null}
      {status === "error" ? (
        <p role="alert" className="text-sm text-parchment-destructive-ink">Could not load your bookmarks.</p>
      ) : null}
      {actionError ? (
        <p role="alert" className="text-sm text-parchment-destructive-ink">{actionError}</p>
      ) : null}
      {status === "ready" ? (
        <BookmarksView
          bookmarks={views}
          layout={phone ? "stack" : "split"}
          selectedId={id}
          onSelect={(next) => navigate(`/bookmarks/${next}`)}
          onBack={() => navigate("/bookmarks")}
          onOpenBookmark={(next) => navigate(`/bookmarks/${next}`)}
          onStatusChange={changeStatus}
          onAddNote={(bookmarkId, text) => void change(() => addBookmarkNote(bookmarkId, text))}
          onDeleteNote={(bookmarkId, noteId) => void change(() => deleteBookmarkNote(bookmarkId, noteId))}
          onRemove={(bookmarkId) => void remove(bookmarkId)}
          argumentSpans={detail && detail.id === id ? detail.argumentSpans : []}
          onLinkPassage={(bookmarkId, spanId) =>
            void change(() => linkSpan(Number(spanId), { bookmarkId: Number(bookmarkId) }))
          }
        />
      ) : null}
    </section>
  )
}
