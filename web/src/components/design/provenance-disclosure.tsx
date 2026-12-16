import type { ReactNode } from "react"
import { CollapsibleSection } from "@/components/design/collapsible-section"
import { ProvenanceCrossReferences } from "@/components/design/provenance-cross-references"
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
      <dt className="text-[11px] font-bold uppercase tracking-wider text-parchment-accent">{label}</dt>
      <dd className="break-words text-[13px] leading-[1.44] text-parchment-muted-ink">{children}</dd>
    </div>
  )
}

const stageText = (use: StageUse) => (use ? `${use.model.replace(/^anthropic:/, "")}, ${use.effort} effort` : null)

// The server's model ids, shown without the provider prefix, as the settings screen does.
function modelsText(models: ProvenanceRecord["models"]): string {
  const parts = [stageText(models.plan) && `Search planning ${stageText(models.plan)}`, stageText(models.select) && `Selection ${stageText(models.select)}`]
  const text = parts.filter(Boolean).join("; ")
  return text || NOT_RECORDED
}

export function ProvenanceDisclosure({ provenance: p, crossReferences, onOpenBookmark, defaultOpen = false }: ProvenanceDisclosureProps) {
  const text = (value: string | null | undefined) => (value ? value : NOT_RECORDED)

  return (
    <CollapsibleSection title="How this was found" defaultOpen={defaultOpen} variant="provenance">
      <div className="flex flex-col gap-[11px] bg-parchment-annotation-paper p-[15px]">
        <dl className="flex flex-col gap-[11px]">
          <Row label="WHY IT WAS RECOMMENDED">{text(p?.why)}</Row>
          <Row label="CLAIM PATH">{p && p.claimPath.length > 0 ? p.claimPath.join(" → ") : NOT_RECORDED}</Row>
          <Row label="EVIDENCE AND RECENCY">
            {p && (p.evidence || p.recency) ? [p.evidence, p.recency].filter(Boolean).join(" · ") : NOT_RECORDED}
          </Row>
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
                <ul className="flex flex-col gap-1">
                  {p.candidates.map((c) => (
                    <li key={c.id}>
                      {c.title}
                      {c.chosen && <span className="ml-2 text-xs font-semibold">Chosen</span>}
                    </li>
                  ))}
                </ul>
              )
            ) : (
              NOT_RECORDED
            )}
          </Row>
          <Row label="RUN CHOICES">{p ? modelsText(p.models) : NOT_RECORDED}</Row>
          <Row label="SAVED">{p ? p.savedAt.slice(0, 10) : NOT_RECORDED}</Row>
        </dl>
        <CollapsibleSection title="Argument text at time of saving">
          <p className="break-words">{text(p?.argumentText)}</p>
        </CollapsibleSection>
        {crossReferences ? <ProvenanceCrossReferences crossReferences={crossReferences} onOpenBookmark={onOpenBookmark} /> : null}
      </div>
    </CollapsibleSection>
  )
}
