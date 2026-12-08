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

const TOKENS = [
  "parchment-paper", "parchment-sheet", "parchment-rule", "parchment-accent", "parchment-ink",
  "parchment-muted-ink", "parchment-count-wash", "parchment-active-wash", "parchment-statistic-wash",
  "parchment-statistic-ink", "parchment-secondary-paper", "parchment-branch-rule",
  "parchment-progress-rule", "parchment-progress-ink", "parchment-pending-ink",
  "parchment-selected-wash", "parchment-claim-preview", "parchment-annotation-paper",
  "parchment-skeleton", "parchment-positive-ink",
]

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
    </main>
  )
}
