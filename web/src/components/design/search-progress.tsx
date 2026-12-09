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
  return (
    <div role="status" className="flex flex-col gap-2">
      <p className="text-[14px] font-bold text-parchment-accent">{CURRENT_STEP[stage]}</p>
      <ol className="flex gap-4 text-[13px] text-parchment-muted-ink">
        {SEARCH_STAGES.map((s) => (
          <li
            key={s}
            aria-current={s === stage ? "step" : undefined}
            className={s === stage ? "font-semibold text-parchment-accent" : undefined}
          >
            {STAGE_NAMES[s]}
          </li>
        ))}
      </ol>
      <p className="text-[13px] text-parchment-muted-ink">{EXPLANATION[stage]}</p>
    </div>
  )
}
