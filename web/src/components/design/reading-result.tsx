import { BookmarkToggle } from "@/components/design/bookmark-toggle"
import { citationsLabel } from "@/lib/bookmark-view"

export type ReadingResult = {
  id: string
  title: string
  href?: string
  kind: string
  authors: string[]
  year?: number
  venue?: string
  citedBy?: number
  reason: string
  openAccess: boolean
  alsoSurfacedFor: string[]
  saved: boolean
}

type ReadingResultCardProps = ReadingResult & {
  onToggleBookmark: (id: string) => void
}

const MAX_AUTHORS = 4

function metadataLine({ kind, authors, year, venue, citedBy }: ReadingResult): string {
  const shownAuthors = authors.slice(0, MAX_AUTHORS).join(", ")
  const authorPart = authors.length > MAX_AUTHORS ? `${shownAuthors} et al.` : shownAuthors
  const parts = [
    kind,
    authorPart,
    year === undefined ? undefined : String(year),
    venue,
    citationsLabel(citedBy ?? null),
  ]
  return parts.filter((part): part is string => Boolean(part)).join(" · ")
}

function alsoSurfacedLine(claims: string[]): string {
  const count = claims.length === 1 ? "1 other claim" : `${claims.length} other claims`
  return `Also surfaced for ${count}: ${claims.join(", ")}`
}

export function ReadingResultCard(props: ReadingResultCardProps) {
  const { id, title, href, reason, openAccess, alsoSurfacedFor, saved, onToggleBookmark } = props
  return (
    // The pen's result card: 16 px padding, 10 px gap, 6 px radius. Work titles carry no arrow.
    <article className="flex flex-col gap-2.5 rounded-[6px] border border-border bg-card p-4">
      <h3 className="font-sans text-base font-semibold text-parchment-accent">
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer">
            {title}
          </a>
        ) : (
          title
        )}
      </h3>
      <p className="text-[11px] text-parchment-muted-ink">{metadataLine(props)}</p>
      <p className="text-[13px] text-parchment-ink">{reason}</p>
      <p className={openAccess ? "text-[12px] text-parchment-positive-ink" : "text-[12px] text-parchment-muted-ink"}>
        {openAccess ? "Open access (follow the link to the free copy)" : "Publisher page (check your access)"}
      </p>
      {alsoSurfacedFor.length > 0 ? (
        <p className="text-[12px] font-semibold text-parchment-accent">{alsoSurfacedLine(alsoSurfacedFor)}</p>
      ) : null}
      {saved ? <p className="text-xs text-parchment-muted-ink">Reading saved</p> : null}
      <div>
        <BookmarkToggle saved={saved} onSavedChange={() => onToggleBookmark(id)} label={title} />
      </div>
    </article>
  )
}
