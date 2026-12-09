import { cn } from "@/lib/utils"

type StructuringProgressProps = {
  className?: string
}

export function StructuringProgress({ className }: StructuringProgressProps) {
  return (
    <div role="status" className={cn("flex flex-col gap-1", className)}>
      <p className="text-[14px] font-bold text-parchment-accent">Structuring argument…</p>
      <p className="text-[13px] text-parchment-muted-ink">
        Your text is read-only for now. Claims will appear below when they're ready.
      </p>
    </div>
  )
}
