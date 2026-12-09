import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export const FEEDBACK_VARIANTS = ["empty", "error", "noClaims"] as const
export type FeedbackVariant = (typeof FEEDBACK_VARIANTS)[number]

// One place for each state's copy. The noClaims action is a recommendation,
// not in the design master; change it here if the copy is revised.
const FEEDBACK_COPY: Record<FeedbackVariant, { message: string; action: string; colour: string }> = {
  empty: {
    message: "No arguments yet. Start by creating a new argument.",
    action: "New argument",
    colour: "text-parchment-muted-ink",
  },
  error: {
    message: "Could not load your arguments.",
    action: "Retry",
    colour: "text-parchment-destructive-ink",
  },
  noClaims: {
    message: "No claims were found. Try adding more detail to the argument.",
    action: "Edit argument",
    colour: "text-parchment-muted-ink",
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
      <p className={cn("text-[13px]", copy.colour)}>{copy.message}</p>
      <Button variant="outline" onClick={onAction}>
        {copy.action}
      </Button>
    </div>
  )
}
