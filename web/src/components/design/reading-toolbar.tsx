import { XIcon } from "lucide-react"

type ReadingToolbarProps = {
  onClose: () => void
}

// The pane header's only control: an icon button, 44 px square with a 20 px icon, a sheet fill and a rule border, as in the pen (Close reading, b2Ku3).
// Search again lives in the pane body.
export function ReadingToolbar({ onClose }: ReadingToolbarProps) {
  return (
    <div className="flex items-center justify-end gap-2">
      <button
        type="button"
        aria-label="Close reading"
        data-close-reading
        onClick={onClose}
        className="flex size-11 items-center justify-center rounded-md border border-parchment-rule bg-parchment-sheet text-parchment-ink hover:bg-parchment-active-wash focus-visible:outline-2 focus-visible:outline-parchment-accent"
      >
        <XIcon aria-hidden="true" className="size-5" />
      </button>
    </div>
  )
}
