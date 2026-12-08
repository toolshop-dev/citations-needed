import { ArrowUp } from "lucide-react"
import { Button } from "@/components/ui/button"

export function SubmitButton({ disabled, onClick }: { disabled?: boolean; onClick?: () => void }) {
  return (
    <Button size="submit" disabled={disabled} onClick={onClick} aria-label="Structure argument">
      <ArrowUp className="text-parchment-sheet" />
    </Button>
  )
}
