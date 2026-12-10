import { X } from "lucide-react"
import { Button } from "@/components/ui/button"

type ReadingToolbarProps = {
  onSearchAgain: () => void
  // Re-runs the searches with the model cache bypassed, so the replies are fresh model calls.
  onSearchAgainWithoutCache: () => void
  onClose: () => void
}

export function ReadingToolbar({ onSearchAgain, onSearchAgainWithoutCache, onClose }: ReadingToolbarProps) {
  return (
    <div className="flex items-center justify-end gap-2">
      <Button variant="ghost" onClick={onSearchAgain}>
        Search again
      </Button>
      <Button variant="ghost" onClick={onSearchAgainWithoutCache}>
        Search again without cache
      </Button>
      <Button variant="ghost" aria-label="Close reading" onClick={onClose}>
        <X />
      </Button>
    </div>
  )
}
