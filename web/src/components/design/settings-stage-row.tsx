import { SelectField, type SelectOption } from "@/components/design/select-field"
import { cn } from "@/lib/utils"

export type EffortLevel = "low" | "medium" | "high"

export const EFFORT_OPTIONS: SelectOption[] = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
]

type SettingsStageRowProps = {
  variant: "desktop" | "phone"
  stage: string
  model: string
  modelOptions: SelectOption[]
  effort: EffortLevel
  onModelChange: (model: string) => void
  onEffortChange: (effort: EffortLevel) => void
}

// Changes apply at once. There is no submit or save control.
export function SettingsStageRow({
  variant,
  stage,
  model,
  modelOptions,
  effort,
  onModelChange,
  onEffortChange,
}: SettingsStageRowProps) {
  return (
    <section
      aria-label={stage}
      className={cn(
        "flex gap-3 rounded-[var(--radius)] border border-border bg-card p-3",
        variant === "desktop" ? "flex-row items-end" : "flex-col"
      )}
    >
      <h3 className={cn("text-sm font-semibold text-parchment-accent", variant === "desktop" && "min-w-40 self-center")}>
        {stage}
      </h3>
      <div className={cn("flex gap-3", variant === "desktop" ? "flex-1" : "flex-col")}>
        <SelectField label="Model" value={model} onValueChange={onModelChange} options={modelOptions} />
        <SelectField
          label="Effort"
          value={effort}
          onValueChange={(v) => onEffortChange(v as EffortLevel)}
          options={EFFORT_OPTIONS}
        />
      </div>
    </section>
  )
}
