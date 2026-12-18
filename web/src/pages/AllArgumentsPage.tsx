import { ChevronRightIcon, Files } from "lucide-react"
import { layoutClasses } from "@/lib/page-layouts"
import { ArgumentListRow } from "@/components/design/argument-list-row"
import { ArgumentSkeletonRow } from "@/components/design/argument-skeleton-row"
import { ArgumentsEmptyState } from "@/components/design/arguments-empty-state"
import { Masthead } from "@/components/design/sticky-masthead"
import { FeedbackMessage } from "@/components/design/feedback-message"
import { listArguments } from "@/lib/api"
import { shortDate } from "@/lib/format"
import { hashHref } from "@/lib/router"
import { useRequest } from "@/lib/request"

const SKELETON_ROWS = [0, 1, 2]

export type ArgumentsList = ReturnType<typeof useRequest<Awaited<ReturnType<typeof listArguments>>>>

// The argument rows, or the skeleton, error or empty state in their place. The home and the list screen both use it.
// limit shows only the first rows; the list screen shows them all. variant "list" is the list screen's own rows and
// states (pen s7AAOs, XfrS4, y1aeYq, GcCW2, FgpZk); the home keeps its own skeleton, error and empty states but
// draws the same rows as the list.
export function ArgumentRows({
  list,
  limit,
  variant = "home",
  onStart,
}: {
  list: ArgumentsList
  limit?: number
  variant?: "home" | "list"
  onStart?: () => void
}) {
  if (variant === "list") return <ListArgumentRows list={list} />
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
  if (list.data.length === 0) {
    return (
      <ArgumentsEmptyState
        icon={Files}
        titleSize="home"
        title="Nothing to revisit yet"
        guidance="Submit your first argument above, and it’ll appear here."
        action={{ label: "Start an argument", onClick: onStart }}
      />
    )
  }
  return <ArgumentRowList rows={limit === undefined ? list.data : list.data.slice(0, limit)} />
}

// One wrapper for every argument row: the list screen's flush row with its rule. The home and the list both use it.
function ArgumentRowList({ rows }: { rows: Awaited<ReturnType<typeof listArguments>> }) {
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((row) => (
        <li key={row.id} className="border-b border-parchment-rule pb-3">
          <a href={hashHref(`/arguments/${row.id}`)} className="block">
            <ArgumentListRow
              flush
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

// The list screen's states. Its rows come from ArgumentRowList.
function ListArgumentRows({ list }: { list: ArgumentsList }) {
  if (list.status === "loading") {
    return (
      <div aria-busy="true" className="flex flex-col">
        {SKELETON_ROWS.map((i) => (
          <ArgumentSkeletonRow key={i} className="py-[5px]" />
        ))}
      </div>
    )
  }
  if (list.status === "error") {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-parchment-destructive-ink">Could not load your arguments.</p>
        <button type="button" onClick={list.retry} className="text-sm font-semibold text-parchment-accent">
          Try again
        </button>
      </div>
    )
  }
  if (list.data.length === 0) {
    return (
      <ArgumentsEmptyState
        icon={Files}
        titleSize="list"
        title="No arguments yet"
        guidance="Start with a claim or a rough draft. Your arguments will appear here after you submit them."
        action={{ label: "Start an argument", href: hashHref("/arguments") }}
      />
    )
  }
  return <ArgumentRowList rows={list.data} />
}

// The full list of arguments, reached from "View all arguments" on the home. The masthead carries the breadcrumb
// back to the home; the page has no other header action.
export function AllArgumentsPage() {
  const list = useRequest((signal) => listArguments(signal), [])
  const hasRows = list.status === "ready" && list.data.length > 0
  const isEmpty = list.status === "ready" && list.data.length === 0

  return (
    <section className={layoutClasses("listColumn")}>
      <div className="flex flex-col">
        <Masthead
          title="All arguments"
          size="text-[30px] font-medium leading-[1.08] md:text-[38px]"
          inset="px-5 md:px-10"
          spacing="gap-[5px] py-3 md:pt-5 md:pb-[18px]"
          breadcrumbs={
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[12px]">
              <a href={hashHref("/arguments")} className="text-[12px] font-medium text-parchment-accent">
                Arguments
              </a>
              <ChevronRightIcon aria-hidden="true" className="size-3 text-parchment-muted-ink" />
              <span className="text-[12px] font-semibold text-parchment-ink">All arguments</span>
            </nav>
          }
          context={<p className="text-[14px] leading-[1.46] text-parchment-muted-ink">Revisit saved works and the claims they’re linked to.</p>}
        />
        <div
          data-slot="list-content"
          className={
            isEmpty ? "flex flex-col px-5 pt-[42px] pb-8 md:px-10 md:pt-[72px] md:pb-10" : "flex flex-col gap-3 px-5 pt-4 pb-7 md:px-10 md:pb-9"
          }
        >
          {hasRows && <p className="text-[11px] font-bold tracking-[1.35px] text-parchment-accent">LAST UPDATED</p>}
          <ArgumentRows list={list} variant="list" />
        </div>
      </div>
    </section>
  )
}
