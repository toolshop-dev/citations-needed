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
  // The stage's place in the settings, shown before its name ("01 Structuring").
  number: string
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
  number,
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
      <h3 className={cn("flex flex-col gap-1", variant === "desktop" && "min-w-40 self-center")}>
        <span className="font-sans text-[11px] font-bold text-parchment-accent">{number}</span>{" "}
        <span className="font-sans text-base font-semibold text-parchment-ink">{stage}</span>
      </h3>
      <div className={cn("gap-3", variant === "desktop" ? "flex flex-1" : "grid grid-cols-2")}>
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
