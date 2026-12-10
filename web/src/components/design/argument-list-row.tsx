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
  const counts = [
    plural(claimCount, "claim", "claims"),
    `${flaggedCount} flagged`,
    plural(bookmarkCount, "bookmark", "bookmarks"),
  ]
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
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {counts.map((c) => (
            <span key={c}>{c}</span>
          ))}
        </div>
        <span>{lastChanged}</span>
      </div>
    </div>
  )
}
