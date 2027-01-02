import type { ReactNode } from "react"
import { ChosenChip } from "@/components/design/chosen-chip"
import { CollapsibleSection } from "@/components/design/collapsible-section"
import { ProvenanceCrossReferences } from "@/components/design/provenance-cross-references"
import { evidenceLabel, recencyLabel } from "@/lib/claim-tree"
import { shortDate } from "@/lib/format"
import type { CrossReference, ProvenanceRecord, StageUse } from "@/types/bookmarks"

type ProvenanceDisclosureProps = {
  // Null for a bookmark saved before provenance was recorded.
  provenance: ProvenanceRecord | null
  crossReferences: CrossReference | null
  onOpenBookmark: (id: string) => void
  defaultOpen?: boolean
}

export const NOT_RECORDED = "Not recorded for this bookmark"

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-[11px]">
      <dt className="text-[11px] font-bold tracking-[1.25px] text-parchment-accent uppercase">{label}</dt>
      <dd className="text-[13px] leading-[1.44] break-words text-parchment-muted-ink">{children}</dd>
    </div>
  )
}

// The effort a stage used, capitalised as the screens word it: "Low". The model is stored but not shown.
const effortText = (use: StageUse) => (use ? use.effort.charAt(0).toUpperCase() + use.effort.slice(1) : null)

// Run choices show effort only, e.g. "Search planning: Low · Selection: Medium".
function runChoicesText(models: ProvenanceRecord["models"]): string {
  const parts = [
    effortText(models.plan) && `Search planning: ${effortText(models.plan)}`,
    effortText(models.select) && `Selection: ${effortText(models.select)}`,
  ]
  return parts.filter(Boolean).join(" · ") || NOT_RECORDED
}

// Evidence and recency as their labels, e.g. "Statistic needed · Needs recent sources".
function evidenceAndRecencyText(p: ProvenanceRecord): string {
  const parts = [evidenceLabel(p.evidence), recencyLabel(p.recency)].filter((part): part is string => Boolean(part))
  return parts.length > 0 ? parts.join(" · ") : NOT_RECORDED
}

export function ProvenanceDisclosure({ provenance: p, crossReferences, onOpenBookmark, defaultOpen = false }: ProvenanceDisclosureProps) {
  const text = (value: string | null | undefined) => (value ? value : NOT_RECORDED)

  return (
    <CollapsibleSection title="How this was found" defaultOpen={defaultOpen} variant="provenance">
      <div className="flex flex-col gap-[11px] bg-parchment-annotation-paper p-[15px]">
        <dl className="flex flex-col gap-[11px]">
          <Row label="WHY IT WAS RECOMMENDED">{text(p?.why)}</Row>
          <Row label="CLAIM PATH">{p && p.claimPath.length > 0 ? p.claimPath.join(" → ") : NOT_RECORDED}</Row>
          <Row label="EVIDENCE AND RECENCY">{p ? evidenceAndRecencyText(p) : NOT_RECORDED}</Row>
          <Row label="GAP NOTE">{text(p?.gapNote)}</Row>
          <Row label="SUB-CLAIMS SENT AS CONTEXT">
            {p?.subClaims ? (p.subClaims.length === 0 ? "None" : <ul>{p.subClaims.map((s, i) => <li key={`${i}-${s}`}>{s}</li>)}</ul>) : NOT_RECORDED}
          </Row>
          <Row label="SEARCH QUERIES">
            {p ? (p.queries.length === 0 ? "None" : <ul>{p.queries.map((q) => <li key={q}>{q}</li>)}</ul>) : NOT_RECORDED}
          </Row>
          <Row label="CANDIDATES">
            {p ? (
              p.candidates.length === 0 ? (
                "None"
              ) : (
                <ul className="flex flex-col gap-2">
                  {p.candidates.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-[10px]">
                      <span>{c.title}</span>
                      {c.chosen ? <ChosenChip /> : null}
                    </li>
                  ))}
                </ul>
              )
            ) : (
              NOT_RECORDED
            )}
          </Row>
          <Row label="RUN CHOICES">{p ? runChoicesText(p.models) : NOT_RECORDED}</Row>
          <Row label="SAVED">{p ? shortDate(p.savedAt) : NOT_RECORDED}</Row>
        </dl>
        <CollapsibleSection title="Argument text at time of saving" variant="provenance">
          <p className="text-[13px] leading-[1.44] break-words text-parchment-muted-ink">{text(p?.argumentText)}</p>
        </CollapsibleSection>
        {crossReferences ? (
          <>
            <div aria-hidden="true" className="h-px w-full bg-parchment-rule" />
            <ProvenanceCrossReferences crossReferences={crossReferences} onOpenBookmark={onOpenBookmark} />
          </>
        ) : null}
      </div>
    </CollapsibleSection>
  )
}
