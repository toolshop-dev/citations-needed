import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export const FEEDBACK_VARIANTS = ["empty", "error", "noClaims"] as const
export type FeedbackVariant = (typeof FEEDBACK_VARIANTS)[number]

// One place for each state's copy. The empty state has no action: the page's
// header link is the only action there. The noClaims action is a recommendation,
// not in the design master; change it here if the copy is revised.
const FEEDBACK_COPY: Record<
  FeedbackVariant,
  { message: string; action?: string; colour: string; size: string }
> = {
  empty: {
    message: "No arguments yet. Start by creating a new argument.",
    colour: "text-parchment-muted-ink",
    size: "text-sm",
  },
  error: {
    message: "Could not load your arguments.",
    action: "Try again",
    colour: "text-parchment-destructive-ink",
    size: "text-sm",
  },
  noClaims: {
    message: "No claims were found. Try adding more detail to the argument.",
    action: "Edit argument",
    colour: "text-parchment-muted-ink",
    size: "text-[13px]",
  },
}

type FeedbackMessageProps = {
  variant: FeedbackVariant
  onAction?: () => void
  className?: string
}

export function FeedbackMessage({ variant, onAction, className }: FeedbackMessageProps) {
  const copy = FEEDBACK_COPY[variant]
  return (
    <div className={cn("flex flex-col items-start gap-1.5", className)}>
      <p className={cn(copy.size, copy.colour)}>{copy.message}</p>
      {copy.action && (
        <Button variant="outline" onClick={onAction}>
          {copy.action}
        </Button>
      )}
    </div>
  )
}
