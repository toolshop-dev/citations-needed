import { cn } from "@/lib/utils"

type ArgumentSkeletonRowProps = {
  className?: string
}

export function ArgumentSkeletonRow({ className }: ArgumentSkeletonRowProps) {
  return (
    <div aria-hidden="true" className={cn("flex w-full flex-col gap-2", className)}>
      <div className="h-3 w-[370px] max-w-full rounded-[3px] bg-parchment-skeleton" />
      <div className="h-3 w-[206px] max-w-full rounded-[3px] bg-parchment-skeleton" />
      <div className="h-px w-full bg-parchment-rule" />
    </div>
  )
}
