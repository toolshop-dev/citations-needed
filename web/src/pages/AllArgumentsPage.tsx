import { layoutClasses } from "@/lib/page-layouts"
import { ArgumentListRow } from "@/components/design/argument-list-row"
import { ArgumentSkeletonRow } from "@/components/design/argument-skeleton-row"
import { FeedbackMessage } from "@/components/design/feedback-message"
import { buttonVariants } from "@/components/ui/button"
import { listArguments } from "@/lib/api"
import { shortDate } from "@/lib/format"
import { hashHref } from "@/lib/router"
import { useRequest } from "@/lib/request"

const SKELETON_ROWS = [0, 1, 2]

export type ArgumentsList = ReturnType<typeof useRequest<Awaited<ReturnType<typeof listArguments>>>>

// The argument rows, or the skeleton, error or empty state in their place. The home and the list screen both use it.
// limit shows only the first rows; the list screen shows them all.
export function ArgumentRows({ list, limit }: { list: ArgumentsList; limit?: number }) {
  if (list.status === "loading") {
    return (
      <div aria-busy="true" className="flex flex-col gap-4">
        {SKELETON_ROWS.map((i) => (
          <ArgumentSkeletonRow key={i} />
        ))}
      </div>
    )
  }
  if (list.status === "error") return <FeedbackMessage variant="error" onAction={list.retry} />
  if (list.data.length === 0) return <FeedbackMessage variant="empty" />
  const rows = limit === undefined ? list.data : list.data.slice(0, limit)
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((row) => (
        <li key={row.id}>
          <a href={hashHref(`/arguments/${row.id}`)} className="block">
            <ArgumentListRow
              title={row.title}
              claimCount={row.claimCount}
              flaggedCount={row.flaggedCount}
              bookmarkCount={row.bookmarkCount}
              lastChanged={shortDate(row.updatedAt)}
            />
          </a>
        </li>
      ))}
    </ul>
  )
}

// The full list of arguments, reached from "View all arguments" on the home.
export function AllArgumentsPage() {
  const list = useRequest((signal) => listArguments(signal), [])

  return (
    <section className={layoutClasses("listColumn")}>
      <a href={hashHref("/arguments")} className="self-start py-[7px] text-[13px] font-semibold text-parchment-accent">←  Arguments</a>
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="text-[11px] font-bold uppercase tracking-wide text-parchment-accent">WORKSPACE</p>
          <h1 className="font-heading text-[39px] text-parchment-ink md:text-[48px]">Arguments</h1>
        </div>
        <a href={hashHref("/arguments")} className={buttonVariants()}>
          <span aria-hidden="true">＋  </span>New argument
        </a>
      </div>
      <ArgumentRows list={list} />
    </section>
  )
}
