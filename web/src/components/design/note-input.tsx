import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

export function NoteInput({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <Textarea
      placeholder="Write a note…"
      className={cn(
        "min-h-0 w-full rounded-[var(--radius)] border-border bg-card px-3 py-2.5 text-[13px] text-foreground placeholder:text-muted-foreground",
        className,
      )}
      {...props}
    />
  )
}
