import { CheckIcon, CircleDotIcon, CircleIcon, LoaderCircleIcon } from "lucide-react"
import { cn } from "@/lib/utils"

export const SEARCH_STAGES = ["planning", "searching", "selection"] as const
export type SearchStage = (typeof SEARCH_STAGES)[number]

const STAGE_NAMES: Record<SearchStage, string> = {
  planning: "Plan searches",
  searching: "Search OpenAlex",
  selection: "Choose matches",
}

const CURRENT_STEP: Record<SearchStage, string> = {
  planning: "Planning searches…",
  searching: "Searching OpenAlex…",
  selection: "Choosing the best matches…",
}

const EXPLANATION: Record<SearchStage, string> = {
  planning: "Turning this claim and its evidence gap into search terms.",
  searching: "Looking for relevant works in the scholarly index.",
  selection: "Reviewing candidate works and available abstracts for this claim.",
}

type SearchProgressProps = {
  stage: SearchStage
}

export function SearchProgress({ stage }: SearchProgressProps) {
  const current = SEARCH_STAGES.indexOf(stage)
  return (
    <div role="status" className="flex flex-col gap-[9px] rounded-[6px] border border-parchment-progress-rule bg-parchment-active-wash p-3.5">
      <div className="flex items-center gap-2">
        <LoaderCircleIcon className="size-4 shrink-0 text-parchment-accent motion-safe:animate-spin" aria-hidden="true" />
        <p className="text-[14px] font-bold text-parchment-accent">{CURRENT_STEP[stage]}</p>
      </div>
      <ol className="flex flex-col gap-1 pt-1">
        {SEARCH_STAGES.map((s, i) => {
          const Icon = i < current ? CheckIcon : i === current ? CircleDotIcon : CircleIcon
          const ink = i < current ? "text-parchment-muted-ink" : i === current ? "font-bold text-parchment-accent" : "text-parchment-progress-ink"
          const iconInk = i === current ? "text-parchment-accent" : i > current ? "text-parchment-pending-ink" : undefined
          return (
            <li
              key={s}
              aria-current={s === stage ? "step" : undefined}
              className={cn("flex items-center gap-2 text-[12px]", ink)}
            >
              <Icon className={cn("size-4 shrink-0", iconInk)} aria-hidden="true" />
              {STAGE_NAMES[s]}
            </li>
          )
        })}
      </ol>
      <p className="text-[13px] text-parchment-progress-ink">{EXPLANATION[stage]}</p>
    </div>
  )
}
