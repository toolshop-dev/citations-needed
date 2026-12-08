import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

export type SelectOption = { value: string; label: string }

type SelectFieldProps = {
  label: string
  value: string
  onValueChange: (value: string) => void
  options: SelectOption[]
}

export function SelectField({ label, value, onValueChange, options }: SelectFieldProps) {
  return (
    <div className="flex w-full flex-col gap-[5px]">
      <span className="text-xs text-parchment-muted-ink">{label}</span>
      <Select value={value} onValueChange={(v) => v && onValueChange(v)}>
        <SelectTrigger
          aria-label={label}
          className="h-auto w-full rounded-[var(--radius)] border-border bg-card px-2.5 py-[9px] text-[13px] text-parchment-ink data-[placeholder]:text-parchment-muted-ink"
        >
          <SelectValue>{(v: string | null) => options.find((o) => o.value === v)?.label ?? v}</SelectValue>
        </SelectTrigger>
        <SelectContent className="rounded-[var(--radius)] border-border bg-card p-2.5 text-xs text-parchment-accent">
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value} className="text-xs text-parchment-accent">
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
