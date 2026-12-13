import { Button } from "@/components/ui/button"

type ReadingToolbarProps = {
  onClose: () => void
}

// The pane header's only control. Search again lives in the pane body.
export function ReadingToolbar({ onClose }: ReadingToolbarProps) {
  return (
    <div className="flex items-center justify-end gap-2">
      <Button variant="ghost" data-close-reading onClick={onClose} className="text-parchment-accent">
        × Close
      </Button>
    </div>
  )
}
