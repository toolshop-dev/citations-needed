import { useState } from "react"
import { Button } from "@/components/ui/button"

export type PassageLinkerProps = {
  // The text of the selected passage, as the card quoted it.
  quote: string
  // The claims of the argument the passage can rest on.
  claims: { id: string; text: string }[]
  busy?: boolean
  error?: string | null
  onLink: (claimId: string) => void
  onClear: () => void
}

// The selected passage and the claim it should rest on. The page makes the requests; this shows the choice and its error.
export function PassageLinker({ quote, claims, busy = false, error = null, onLink, onClear }: PassageLinkerProps) {
  const [claimId, setClaimId] = useState("")
  return (
    <section
      aria-label="Passage to link"
      data-slot="passage-linker"
      className="flex flex-col gap-3 rounded-[var(--radius)] border border-border bg-card p-4"
    >
      <h3 className="text-[12px] font-semibold uppercase tracking-wide text-parchment-muted-ink">Selected passage</h3>
      <q className="text-sm text-parchment-ink">{quote}</q>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Claim to link"
          value={claimId}
          onChange={(e) => setClaimId(e.target.value)}
          className="min-w-0 flex-1 rounded-[var(--radius)] border border-border bg-card px-2.5 py-[9px] text-[13px] text-parchment-ink"
        >
          <option value="">Choose a claim</option>
          {claims.map((c) => (
            <option key={c.id} value={c.id}>
              {c.text}
            </option>
          ))}
        </select>
        <Button disabled={claimId === "" || busy} onClick={() => onLink(claimId)}>
          Link passage
        </Button>
        <Button variant="ghost" onClick={onClear}>
          Clear
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-[13px] text-parchment-destructive-ink">
          {error}
        </p>
      ) : null}
    </section>
  )
}
