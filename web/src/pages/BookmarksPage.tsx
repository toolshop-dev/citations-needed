import { layoutClasses } from "@/lib/page-layouts"
import { useEffect, useMemo, useState } from "react"
import { ChevronRightIcon } from "lucide-react"
import { BookmarksView } from "@/components/design/bookmarks-view"
import { WorkTitle } from "@/components/design/bookmark-detail"
import { Masthead } from "@/components/design/sticky-masthead"
import type { ReadingStatus } from "@/components/design/reading-status"
import {
  addBookmarkNote,
  type BookmarkDetailRecord,
  type BookmarkRecord,
  deleteBookmark,
  deleteBookmarkNote,
  exportBookmarks,
  getBookmark,
  setBookmarkStatus,
} from "@/lib/api"
import { mastheadMetadata, STATUS_VALUE, toBookmark } from "@/lib/bookmark-view"
import { downloadJson } from "@/lib/download"
import { hashHref, navigate } from "@/lib/router"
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
  const [exporting, setExporting] = useState(false)
  // Phone detail: whether the masthead cut the work's title to three lines. If it did, the detail shows the full title.
  const [titleClamped, setTitleClamped] = useState(false)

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

  const exportAll = async () => {
    setActionError(null)
    setExporting(true)
    try {
      const data = await exportBookmarks()
      downloadJson(`citations-needed-bookmarks-${data.exportedAt.slice(0, 10)}.json`, data)
    } catch {
      setActionError("Could not export your bookmarks. Try again.")
    } finally {
      setExporting(false)
    }
  }

  // On phone, a selected bookmark's masthead is its page: "Bookmarks › Saved reading", the work title and its metadata.
  const phoneDetail = phone ? (views.find((v) => v.id === id) ?? null) : null

  return (
    <section className={layoutClasses("bookmarksColumn")}>
      {phoneDetail ? (
        <Masthead
          key="detail"
          title={<WorkTitle bookmark={phoneDetail} />}
          titleLines={3}
          onTitleClampChange={setTitleClamped}
          size="text-[28px] font-medium leading-[1.08]"
          inset="md:px-10"
          spacing="gap-[5px] pt-3 pb-3"
          breadcrumbs={
            <nav aria-label="Breadcrumb">
              <ol className="flex items-center gap-2 text-xs">
                <li>
                  <a href={hashHref("/bookmarks")} className="font-medium text-parchment-accent">
                    Bookmarks
                  </a>
                </li>
                <li aria-hidden="true" className="flex text-parchment-muted-ink">
                  <ChevronRightIcon className="size-3" />
                </li>
                <li aria-current="page" className="font-semibold text-parchment-ink">Saved reading</li>
              </ol>
            </nav>
          }
          context={<p className="line-clamp-2 text-[13px] leading-[1.46] text-parchment-muted-ink">{mastheadMetadata(phoneDetail)}</p>}
        />
      ) : (
      <Masthead
        key="list"
        title="Bookmarks"
        size="text-[30px] font-medium leading-[1.08] md:text-[38px]"
        inset="md:px-10"
        spacing="gap-[5px] pt-3 pb-3 md:pt-5 md:pb-[18px]"
        breadcrumbs={
          <nav aria-label="Breadcrumb">
            <ol className="flex items-center gap-2 text-xs">
              <li className="font-medium text-parchment-muted-ink">Workspace</li>
              <li aria-hidden="true" className="flex text-parchment-muted-ink">
                <ChevronRightIcon className="size-3" />
              </li>
              <li aria-current="page" className="font-semibold text-parchment-ink">Bookmarks</li>
            </ol>
          </nav>
        }
        context={<p className="text-[13px] leading-[1.46] text-parchment-muted-ink md:text-[14px]">Revisit saved works and the claims they’re linked to.</p>}
      />
      )}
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
            fullTitleShown={titleClamped}
            selectedId={id}
            onSelect={(next) => navigate(`/bookmarks/${next}`)}
            onOpenBookmark={(next) => navigate(`/bookmarks/${next}`)}
            onStatusChange={changeStatus}
            onAddNote={(bookmarkId, text) => void change(() => addBookmarkNote(bookmarkId, text))}
            onDeleteNote={(bookmarkId, noteId) => void change(() => deleteBookmarkNote(bookmarkId, noteId))}
            onRemove={(bookmarkId) => void remove(bookmarkId)}
            onExport={() => void exportAll()}
            exporting={exporting}
          />
        ) : null}
      </div>
    </section>
  )
}
