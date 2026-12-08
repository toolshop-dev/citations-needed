import type { ReactNode } from "react"
import { CollapsibleSection } from "@/components/design/collapsible-section"
import { ProvenanceCrossReferences } from "@/components/design/provenance-cross-references"
import type { ProvenanceRecord } from "@/types/bookmarks"

type ProvenanceDisclosureProps = {
  provenance: ProvenanceRecord
  claimId: string
  onOpenBookmark: (id: string) => void
  defaultOpen?: boolean
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-parchment-muted-ink">{label}</dt>
      <dd className="text-sm text-parchment-accent">{children}</dd>
    </div>
  )
}

export function ProvenanceDisclosure({ provenance: p, claimId, onOpenBookmark, defaultOpen = false }: ProvenanceDisclosureProps) {
  return (
    <CollapsibleSection title="How this was found" defaultOpen={defaultOpen}>
      <dl className="flex flex-col gap-3">
        <Row label="Why recommended">{p.whyRecommended}</Row>
        <Row label="Claim path">{p.claimPath.join(" > ")}</Row>
        <Row label="Evidence type and recency">{`${p.evidenceType}; ${p.recency}`}</Row>
        <Row label="Gap note">{p.gapNote}</Row>
        <Row label="Sub-claims sent as context">
          <ul>{p.subClaims.map((s) => <li key={s}>{s}</li>)}</ul>
        </Row>
        <Row label="Search queries">
          <ul>{p.searchQueries.map((q) => <li key={q}>{q}</li>)}</ul>
        </Row>
        <Row label="Candidates">
          <ul className="flex flex-col gap-1">
            {p.candidates.map((c) => (
              <li key={c.title}>
                {c.title}
                {c.chosen && <span className="ml-2 text-xs font-semibold">Chosen</span>}
              </li>
            ))}
          </ul>
        </Row>
        <Row label="Models and effort">{p.models}</Row>
        <Row label="Saved">{`Saved ${p.savedAt.slice(0, 10)}`}</Row>
      </dl>
      <CollapsibleSection title="Argument text as it was">
        <p>{p.argumentAsWritten}</p>
      </CollapsibleSection>
      <ProvenanceCrossReferences
        crossReferences={p.crossReferences}
        currentClaimId={claimId}
        onOpenBookmark={onOpenBookmark}
      />
    </CollapsibleSection>
  )
}
