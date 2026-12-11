import { Button } from "@/components/ui/button"
import { SelectField, type SelectOption } from "@/components/design/select-field"

export type BookmarkFilterValue = {
  argument: string
  claim: string
  evidenceType: string
  savedDate: string
}

// "all" means the filter is not set.
export const NO_FILTERS: BookmarkFilterValue = {
  argument: "all",
  claim: "all",
  evidenceType: "all",
  savedDate: "all",
}

export const SAVED_DATE_OPTIONS: SelectOption[] = [
  { value: "all", label: "Any time" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "365", label: "Last year" },
]

type BookmarkFiltersProps = {
  value: BookmarkFilterValue
  options: { arguments: string[]; claims: string[]; evidenceTypes: string[] }
  onChange: (next: BookmarkFilterValue) => void
  onClear: () => void
}

const toOptions = (values: string[], allLabel: string): SelectOption[] => [
  { value: "all", label: allLabel },
  ...values.map((v) => ({ value: v, label: v })),
]

export function BookmarkFilters({ value, options, onChange, onClear }: BookmarkFiltersProps) {
  const isSet = Object.entries(value).some(([, v]) => v !== "all")
  const set = (key: keyof BookmarkFilterValue) => (next: string) => onChange({ ...value, [key]: next })

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[11px] font-bold uppercase tracking-wide text-parchment-accent">FILTER SAVED READING</p>
      <div className="grid grid-cols-2 gap-2">
        <SelectField label="Argument" value={value.argument} onValueChange={set("argument")} options={toOptions(options.arguments, "All arguments")} />
        <SelectField label="Claim" value={value.claim} onValueChange={set("claim")} options={toOptions(options.claims, "All claims")} />
        <SelectField label="Evidence type" value={value.evidenceType} onValueChange={set("evidenceType")} options={toOptions(options.evidenceTypes, "All types")} />
        <SelectField label="Date saved" value={value.savedDate} onValueChange={set("savedDate")} options={SAVED_DATE_OPTIONS} />
      </div>
      {isSet && (
        <Button variant="ghost" className="self-start" onClick={onClear}>
          Clear filters
        </Button>
      )}
    </div>
  )
}
