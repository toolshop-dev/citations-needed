import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

export const READING_STATUSES = ["To read", "Read", "Used", "Rejected"] as const
export type ReadingStatus = (typeof READING_STATUSES)[number]

type ReadingStatusProps = {
  value: ReadingStatus
  onValueChange: (value: ReadingStatus) => void
}

export function ReadingStatusControl({ value, onValueChange }: ReadingStatusProps) {
  return (
    <ToggleGroup
      value={[value]}
      onValueChange={(next) => {
        const picked = next.find((v) => v !== value)
        if (picked) onValueChange(picked as ReadingStatus)
      }}
      aria-label="Reading status"
      className="flex w-full flex-wrap gap-[5px]"
    >
      {READING_STATUSES.map((status) => (
        <ToggleGroupItem
          key={status}
          value={status}
          className="rounded-[5px] border border-parchment-rule bg-parchment-sheet px-3 py-[9px] text-[13px] font-semibold text-parchment-accent hover:bg-accent data-[pressed]:border-parchment-accent data-[pressed]:bg-parchment-accent data-[pressed]:text-parchment-sheet"
        >
          {status}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
