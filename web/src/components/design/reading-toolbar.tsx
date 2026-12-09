import { X } from "lucide-react"
import { Button } from "@/components/ui/button"

type ReadingToolbarProps = {
  onSearchAgain: () => void
  onClose: () => void
}

export function ReadingToolbar({ onSearchAgain, onClose }: ReadingToolbarProps) {
  return (
    <div className="flex items-center justify-end gap-2">
      <Button variant="ghost" onClick={onSearchAgain}>
        Search again
      </Button>
      <Button variant="ghost" aria-label="Close reading" onClick={onClose}>
        <X />
      </Button>
    </div>
  )
}
