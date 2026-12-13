import { ArgumentListRow } from "@/components/design/argument-list-row"
import { ArgumentSkeletonRow } from "@/components/design/argument-skeleton-row"
import { FeedbackMessage } from "@/components/design/feedback-message"
import { buttonVariants } from "@/components/ui/button"
import { listArguments } from "@/lib/api"
import { shortDate } from "@/lib/format"
import { hashHref, navigate } from "@/lib/router"
import { useRequest } from "@/lib/request"

const SKELETON_ROWS = [0, 1, 2]

export function ArgumentsPage() {
  const list = useRequest((signal) => listArguments(signal), [])

  return (
    <section className="flex flex-col gap-4 pt-6 max-md:pt-[28px] max-md:gap-[22px] md:mx-auto md:w-[948px] md:max-w-[calc(100%-80px)]">
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="text-[11px] font-bold uppercase tracking-wide text-parchment-accent">WORKSPACE</p>
          <h1 className="font-heading text-[38px] text-parchment-ink md:text-[48px]">Arguments</h1>
        </div>
        <a href={hashHref("/arguments/new")} className={buttonVariants()}>
          <span aria-hidden="true">＋  </span>New argument
        </a>
      </div>

      {list.status === "loading" ? (
        <div aria-busy="true" className="flex flex-col gap-4">
          {SKELETON_ROWS.map((i) => (
            <ArgumentSkeletonRow key={i} />
          ))}
        </div>
      ) : list.status === "error" ? (
        <FeedbackMessage variant="error" onAction={list.retry} />
      ) : list.data.length === 0 ? (
        <FeedbackMessage variant="empty" onAction={() => navigate("/arguments/new")} />
      ) : (
        <ul className="flex flex-col gap-2">
          {list.data.map((row) => (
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
      )}
    </section>
  )
}
