import { ArrowUp } from "lucide-react"
import { Button } from "@/components/ui/button"

export function SubmitButton({ disabled, onClick }: { disabled?: boolean; onClick?: () => void }) {
  return (
    <Button
      size="submit"
      disabled={disabled}
      onClick={onClick}
      aria-label="Structure argument"
      className={disabled ? "disabled:bg-parchment-count-wash disabled:opacity-100" : undefined}
    >
      <ArrowUp className={disabled ? "text-parchment-pending-ink" : "text-parchment-sheet"} />
    </Button>
  )
}
