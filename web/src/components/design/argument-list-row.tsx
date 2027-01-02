import { cn } from "@/lib/utils"

export type ArgumentListRowVariant = "desktop" | "phone"

export type ArgumentListRowProps = {
  title: string
  claimCount: number
  flaggedCount: number
  bookmarkCount: number
  lastChanged: string
  variant?: ArgumentListRowVariant
  // flush: the list screen's row (pen r4yo6, kut4j). No card, border or padding; the list draws the rule.
  flush?: boolean
  className?: string
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function ArgumentListRow({
  title,
  claimCount,
  flaggedCount,
  bookmarkCount,
  lastChanged,
  variant = "desktop",
  flush = false,
  className,
}: ArgumentListRowProps) {
  // Pen (Argument list row): one counts line joined with " · ". The desktop date is followed by an
  // arrow (s7AAOs); the phone date has none (XfrS4). The page renders one responsive list, so the
  // desktop arrow is hidden below the sm breakpoint.
  const counts = [
    plural(claimCount, "claim", "claims"),
    plural(flaggedCount, "flagged claim", "flagged claims"),
    plural(bookmarkCount, "bookmark", "bookmarks"),
  ].join(" · ")
  if (flush) {
    return (
      <div
        data-slot="argument-list-row"
        data-variant={variant}
        className={cn(
          "flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-2",
          className,
        )}
      >
        <div className="flex min-w-0 flex-col gap-[5px]">
          {/* Phone keeps each title on one line with an ellipsis (pen k5udzz, XfrS4); desktop wraps (s7AAOs). */}
          <span className="text-[15px] font-semibold text-parchment-ink max-md:truncate">{title}</span>
          <span className="text-[12px] text-parchment-muted-ink">{counts}</span>
        </div>
        <div className="flex items-center text-[12px] text-parchment-muted-ink">
          {/* The date stays on one line (pen s7AAOs): the title wraps to make room, not the date. */}
          <span className="text-[12px] whitespace-nowrap text-parchment-muted-ink">{lastChanged}</span>
          {/* whitespace-pre keeps the pen's four spaces before the arrow; HTML would collapse them. */}
          {variant === "desktop" && <span className="hidden whitespace-pre sm:inline">{"    →"}</span>}
        </div>
      </div>
    )
  }
  return (
    <div
      data-slot="argument-list-row"
      data-variant={variant}
      className={cn(
        "flex w-full flex-col gap-1.5 rounded-[var(--radius)] border border-border bg-card px-4 py-3",
        variant === "desktop" && "sm:flex-row sm:items-center sm:justify-between sm:gap-4",
        className,
      )}
    >
      <span className="truncate text-[15px] font-semibold text-parchment-ink">{title}</span>
      <div className="flex flex-col gap-1.5 text-xs text-parchment-muted-ink sm:flex-row sm:items-center sm:gap-3">
        <span>{counts}</span>
        <span>{lastChanged}</span>
        {variant === "desktop" && <span className="hidden whitespace-pre sm:inline">{"    →"}</span>}
      </div>
    </div>
  )
}
