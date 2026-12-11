import { X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { SHOW_DEBUG_SOURCES } from "@/lib/debug"

type ReadingToolbarProps = {
  onSearchAgain: () => void
  // Re-runs the searches with the model cache bypassed. A debug-only control (see lib/debug.ts).
  onSearchAgainWithoutCache: () => void
  onClose: () => void
  // On phone the pane is full screen, and its header leads back to the claims instead of closing with an icon.
  presentation?: "inline" | "dialog"
}

export function ReadingToolbar({ onSearchAgain, onSearchAgainWithoutCache, onClose, presentation = "inline" }: ReadingToolbarProps) {
  return (
    <div className="flex items-center justify-end gap-2">
      <Button variant="ghost" onClick={onSearchAgain}>
        Search again
      </Button>
      {SHOW_DEBUG_SOURCES ? (
        <Button variant="ghost" onClick={onSearchAgainWithoutCache}>
          Search again without cache
        </Button>
      ) : null}
      {presentation === "dialog" ? (
        <Button variant="ghost" data-close-reading onClick={onClose} className="text-parchment-accent">
          ← Back to claims
        </Button>
      ) : (
        <Button variant="ghost" aria-label="Close reading" data-close-reading onClick={onClose}>
          <X />
        </Button>
      )}
    </div>
  )
}
