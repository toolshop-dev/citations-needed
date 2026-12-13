import { LoaderCircle } from "lucide-react"
import { cn } from "@/lib/utils"

type StructuringProgressProps = {
  className?: string
}

export function StructuringProgress({ className }: StructuringProgressProps) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-col gap-[5px] rounded-[5px] border border-parchment-progress-rule bg-parchment-active-wash px-3 py-[11px]",
        className,
      )}
    >
      <div className="flex items-center gap-2">
        <LoaderCircle aria-hidden="true" className="size-4 text-parchment-accent animate-spin" />
        <p className="text-[14px] font-bold text-parchment-accent">Structuring argument…</p>
      </div>
      <p className="text-[13px] leading-[1.42] text-parchment-progress-ink">
        Your text is read-only for now. Claims will appear below when they’re ready.
      </p>
    </div>
  )
}
