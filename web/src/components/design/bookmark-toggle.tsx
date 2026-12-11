import { Bookmark } from "lucide-react"
import { Toggle } from "@/components/ui/toggle"
import { cn } from "@/lib/utils"

type BookmarkToggleProps = {
  saved: boolean
  onSavedChange: (saved: boolean) => void
  label?: string
  className?: string
  disabled?: boolean
}

export function BookmarkToggle({ saved, onSavedChange, label = "Bookmark", className, disabled = false }: BookmarkToggleProps) {
  return (
    <Toggle
      disabled={disabled}
      pressed={saved}
      onPressedChange={onSavedChange}
      aria-label={saved ? `Remove bookmark: ${label}` : `Bookmark: ${label}`}
      className={cn(
        "h-[34px] w-11 min-w-11 rounded-[var(--radius)] border border-border bg-card p-0 text-parchment-accent hover:bg-accent data-[pressed]:bg-parchment-accent data-[pressed]:text-parchment-sheet",
        className,
      )}
    >
      <Bookmark className="size-[18px]" fill={saved ? "currentColor" : "none"} />
    </Toggle>
  )
}
