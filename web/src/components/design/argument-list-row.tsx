import { cn } from "@/lib/utils"

export type ArgumentListRowVariant = "desktop" | "phone"

export type ArgumentListRowProps = {
  title: string
  claimCount: number
  flaggedCount: number
  bookmarkCount: number
  lastChanged: string
  variant?: ArgumentListRowVariant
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
        {variant === "desktop" && <span className="hidden sm:inline">{"    →"}</span>}
      </div>
    </div>
  )
}
