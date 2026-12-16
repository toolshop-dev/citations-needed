import { layoutClasses } from "@/lib/page-layouts"
import { useEffect, useState } from "react"
import { MastheadAnchor } from "@/components/design/sticky-masthead"
import { SettingsStageRow, type EffortLevel } from "@/components/design/settings-stage-row"
import type { SelectOption } from "@/components/design/select-field"
import { getSettings, saveStageChoice, type SettingsResponse, type Stage, type StageChoice } from "@/lib/api"
import { usePhone } from "@/lib/use-media-query"

const STAGE_ROWS: Array<{ stage: Stage; number: string; label: string }> = [
  { stage: "structure", number: "01", label: "Structuring" },
  { stage: "plan", number: "02", label: "Search planning" },
  { stage: "select", number: "03", label: "Selection (reads abstracts)" },
]

// Model names appear only on this screen (DESIGN_SPEC section 7), without the provider prefix.
const modelOption = (id: string): SelectOption => ({ value: id, label: id.replace(/^anthropic:/, "") })

// Each change is saved as it is made. A failed save puts the previous choice back and says so.
export function SettingsPage() {
  const variant = usePhone() ? "phone" : "desktop"
  const [data, setData] = useState<SettingsResponse | null>(null)
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading")
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    getSettings().then(
      (next) => {
        if (!active) return
        setData(next)
        setStatus("ready")
      },
      () => {
        if (active) setStatus("error")
      },
    )
    return () => {
      active = false
    }
  }, [])

  const change = async (stage: Stage, next: StageChoice) => {
    const before = data?.stages[stage]
    if (!data || !before) return
    setActionError(null)
    setData({ ...data, stages: { ...data.stages, [stage]: next } })
    try {
      await saveStageChoice(stage, next)
    } catch {
      // Restore only this stage: another change may have saved while this one was in flight.
      setData((current) => (current ? { ...current, stages: { ...current.stages, [stage]: before } } : current))
      setActionError("Could not save that choice. Try again.")
    }
  }

  return (
    <section className={layoutClasses("settingsColumn")}>
      {/* The column's gap is 20, so the anchor sits in a block wrapper: the inner column keeps the gap between the page's own children. */}
      <div>
        <MastheadAnchor title="Model settings" className="px-0" />
        <div className="flex flex-col gap-5">
          <h1 className="font-heading text-[38px] text-parchment-ink md:text-[48px]">Model settings</h1>
          <p className="text-sm text-parchment-muted-ink">These choices apply to new runs. Each run records the choices it used.</p>
          {status === "loading" ? <p className="text-sm text-parchment-muted-ink">Loading settings…</p> : null}
          {status === "error" ? (
            <p role="alert" className="text-sm text-parchment-destructive-ink">Could not load your settings. Try again.</p>
          ) : null}
          {data
            ? STAGE_ROWS.map(({ stage, number, label }) => {
                const choice = data.stages[stage]
                return (
                  <SettingsStageRow
                    key={stage}
                    variant={variant}
                    number={number}
                    stage={label}
                    model={choice.model}
                    modelOptions={data.models.map(modelOption)}
                    effort={choice.effort as EffortLevel}
                    onModelChange={(model) => change(stage, { ...choice, model })}
                    onEffortChange={(effort) => change(stage, { ...choice, effort })}
                  />
                )
              })
            : null}
          {actionError ? (
            <p role="alert" className="text-sm text-parchment-destructive-ink">{actionError}</p>
          ) : null}
        </div>
      </div>
    </section>
  )
}
