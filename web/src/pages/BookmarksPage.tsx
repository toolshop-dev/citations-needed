import { layoutClasses } from "@/lib/page-layouts"
import { useEffect, useMemo, useState } from "react"
import { ChevronRightIcon } from "lucide-react"
import { BookmarksView } from "@/components/design/bookmarks-view"
import { MastheadAnchor } from "@/components/design/sticky-masthead"
import type { ReadingStatus } from "@/components/design/reading-status"
import {
  addBookmarkNote,
  type BookmarkDetailRecord,
  type BookmarkRecord,
  deleteBookmark,
  deleteBookmarkNote,
  getBookmark,
  setBookmarkStatus,
} from "@/lib/api"
import { STATUS_VALUE, toBookmark } from "@/lib/bookmark-view"
import { navigate } from "@/lib/router"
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
  // The detail of the selected bookmark, with the id it was loaded for. Reloaded after each change.
  const [detail, setDetail] = useState<{ id: string; record: BookmarkDetailRecord } | null>(null)
  const [version, setVersion] = useState(0)
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    if (id === null) return
    let active = true
    getBookmark(id)
      .then((record) => {
        if (active) setDetail({ id, record })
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
    <section className={layoutClasses("bookmarksColumn")}>
      <MastheadAnchor title="Bookmarks" className="md:px-10" />
      <div className="flex flex-col gap-[5px] border-b border-parchment-rule pt-3 pb-3 md:px-10 md:pt-5 md:pb-[18px]">
        <nav aria-label="Breadcrumb">
          <ol className="flex items-center gap-2 text-xs">
            <li className="font-medium text-parchment-muted-ink">Workspace</li>
            <li aria-hidden="true" className="flex text-parchment-muted-ink">
              <ChevronRightIcon className="size-3" />
            </li>
            <li aria-current="page" className="font-semibold text-parchment-ink">Bookmarks</li>
          </ol>
        </nav>
        <h1 className="font-heading text-[30px] font-medium leading-[1.08] text-parchment-ink md:text-[38px]">Bookmarks</h1>
        <p className="text-[13px] leading-[1.46] text-parchment-muted-ink md:text-[14px]">
          Revisit saved works and the claims they’re linked to.
        </p>
      </div>
      <div className="flex flex-col gap-4 max-md:pt-4 max-md:pb-7">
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
          />
        ) : null}
      </div>
    </section>
  )
}
