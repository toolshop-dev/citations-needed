import { CheckIcon, CircleDotIcon, CircleIcon } from "lucide-react"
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
    <div role="status" className="flex flex-col gap-2 rounded-[6px] border border-parchment-progress-rule bg-parchment-active-wash p-3.5">
      <p className="text-[14px] font-bold text-parchment-accent">{CURRENT_STEP[stage]}</p>
      <ol className="flex flex-col gap-1.5 text-parchment-muted-ink">
        {SEARCH_STAGES.map((s, i) => {
          const Icon = i < current ? CheckIcon : i === current ? CircleDotIcon : CircleIcon
          return (
            <li
              key={s}
              aria-current={s === stage ? "step" : undefined}
              className={cn("flex items-center gap-2 text-[12px]", s === stage && "font-semibold text-parchment-accent")}
            >
              <Icon className="size-3.5 shrink-0" aria-hidden="true" />
              {STAGE_NAMES[s]}
            </li>
          )
        })}
      </ol>
      <p className="text-[13px] text-parchment-progress-ink">{EXPLANATION[stage]}</p>
    </div>
  )
}
