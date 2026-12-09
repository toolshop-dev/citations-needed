import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { BookmarkToggle } from "@/components/design/bookmark-toggle"
import { ReadingStatusControl, type ReadingStatus } from "@/components/design/reading-status"
import { NoteInput } from "@/components/design/note-input"
import { SubmitButton } from "@/components/design/submit-button"
import { SelectField } from "@/components/design/select-field"
import { ArgumentComposer } from "@/components/design/argument-composer"
import { ArgumentListRow } from "@/components/design/argument-list-row"
import { SourceArgumentCard } from "@/components/design/source-argument-card"
import { ClaimRow } from "@/components/design/claim-row"
import { ClaimTree } from "@/components/design/claim-tree"
import { EvidenceBadge } from "@/components/design/evidence-badge"
import { CLAIM_ROW_STATES } from "@/components/design/claim-row-state"
import type { Claim } from "@/lib/claims"

const TOKENS = [
  "parchment-paper", "parchment-sheet", "parchment-rule", "parchment-accent", "parchment-ink",
  "parchment-muted-ink", "parchment-count-wash", "parchment-active-wash", "parchment-statistic-wash",
  "parchment-statistic-ink", "parchment-secondary-paper", "parchment-branch-rule",
  "parchment-progress-rule", "parchment-progress-ink", "parchment-pending-ink",
  "parchment-selected-wash", "parchment-claim-preview", "parchment-annotation-paper",
  "parchment-skeleton", "parchment-positive-ink",
]

const SAMPLE_CLAIMS: Claim[] = [
  {
    id: "supply",
    text: "Housing supply is the main driver of rents",
    evidence: "statistic",
    note: "Give the vacancy rate for the last decade.",
    recency: "recent",
    subclaims: [
      { id: "zoning", text: "Zoning limits how many homes get built", evidence: "source", subclaims: [] },
      {
        id: "demand",
        text: "Demand is growing faster than supply",
        evidence: "counter",
        subclaims: [{ id: "jobs", text: "Jobs are concentrated in a few districts", evidence: "assumption", subclaims: [] }],
      },
    ],
  },
  { id: "emissions", text: "Building near transit cuts emissions", evidence: "logic-gap", subclaims: [] },
  { id: "character", text: "New buildings change the character of older streets", evidence: "holds", subclaims: [] },
]

const SAMPLE_ARGUMENT =
  "Cities should build more housing. When supply is short, rents rise faster than wages, and families move out to places with longer commutes. More homes near jobs and transit would ease prices and cut emissions from driving."

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-border pt-6">
      <h2 className="text-2xl">{title}</h2>
      <div className="flex flex-wrap items-start gap-4">{children}</div>
    </section>
  )
}

export function DesignSystemPage() {
  const [saved, setSaved] = useState(false)
  const [status, setStatus] = useState<ReadingStatus>("To read")
  const [model, setModel] = useState("opt1")
  const [selectedClaim, setSelectedClaim] = useState<string | null>(null)

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-2 px-6 py-10">
      <p className="text-xs uppercase tracking-wider text-parchment-muted-ink">Citations needed / component library</p>
      <h1 className="text-4xl">Design system</h1>

      <Section title="01 / Foundations">
        <div className="grid w-full grid-cols-4 gap-2">
          {TOKENS.map((t) => (
            <div key={t} className="flex items-center gap-2 rounded-[var(--radius)] border border-border p-2">
              <span className="size-6 shrink-0 rounded-[4px] border border-border" style={{ background: `var(--${t})` }} />
              <span className="text-xs text-parchment-muted-ink">{t}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="02 / Actions and forms">
        <Button>＋ New argument</Button>
        <Button variant="outline">Try again</Button>
        <Button variant="ghost">Search again</Button>
        <Button variant="destructive-ghost">Remove bookmark</Button>
        <SubmitButton />
        <SubmitButton disabled />
        <BookmarkToggle saved={saved} onSavedChange={setSaved} label="Structure argument" />
        <Tooltip>
          <TooltipTrigger render={<Button variant="outline">Hover for hint</Button>} />
          <TooltipContent className="rounded-[4px] bg-parchment-ink px-[9px] py-1.5 text-xs text-parchment-sheet">
            Structure argument
          </TooltipContent>
        </Tooltip>
        <div className="flex w-full flex-col gap-4">
          <NoteInput />
          <InputGroup className="!h-11 !bg-card rounded-[var(--radius)] border-border">
            <InputGroupInput placeholder="Paste or describe an argument. Ramble if you like." />
            <InputGroupAddon align="inline-end">
              <SubmitButton disabled />
            </InputGroupAddon>
          </InputGroup>
          <Input placeholder="Plain input" />
          <SelectField
            label="Model"
            value={model}
            onValueChange={setModel}
            options={[
              { value: "opt1", label: "Provider option 1" },
              { value: "opt2", label: "Provider option 2" },
              { value: "opt3", label: "Provider option 3" },
            ]}
          />
          <ReadingStatusControl value={status} onValueChange={setStatus} />
        </div>
      </Section>

      <Section title="04 / Arguments">
        <div className="flex w-full flex-col gap-4">
          <ArgumentComposer onSubmit={() => {}} />
          <ArgumentListRow
            title="Cities should build more housing"
            claimCount={9}
            flaggedCount={3}
            bookmarkCount={2}
            lastChanged="8 Dec 2026"
          />
          <ArgumentListRow
            variant="phone"
            title="Remote work keeps workers at home"
            claimCount={1}
            flaggedCount={1}
            bookmarkCount={0}
            lastChanged="2 Dec 2026"
          />
          <SourceArgumentCard text={SAMPLE_ARGUMENT} />
          <SourceArgumentCard text={SAMPLE_ARGUMENT} structuring />
        </div>
      </Section>

      <Section title="05 / Claim tree">
        <div className="flex w-full flex-col gap-4">
          <div className="grid w-full grid-cols-2 gap-2">
            {CLAIM_ROW_STATES.map((state) => {
              const hasSubclaims = state === "parent" || state === "nested-counter"
              return (
                <ClaimRow
                  key={state}
                  state={state}
                  text="Rents rise when supply is short"
                  evidence={state === "unflagged" ? "holds" : "statistic"}
                  subclaimCount={hasSubclaims ? 2 : 0}
                  readingSaved={state === "nested-counter"}
                >
                  {hasSubclaims ? <ClaimRow text="A sub-claim" evidence="source" state="nested" /> : null}
                </ClaimRow>
              )
            })}
          </div>
          <div className="flex flex-wrap gap-2">
            <EvidenceBadge evidence="statistic" />
            <EvidenceBadge evidence="source" />
            <EvidenceBadge evidence="counter" />
            <EvidenceBadge evidence="assumption" />
            <EvidenceBadge evidence="logic-gap" />
            <EvidenceBadge evidence="holds" />
          </div>
          <ClaimTree claims={SAMPLE_CLAIMS} selectedClaimId={selectedClaim} onFindReading={setSelectedClaim} />
        </div>
      </Section>
    </main>
  )
}
