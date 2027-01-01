import { layoutClasses } from "@/lib/page-layouts"
import { cloneElement, isValidElement, useEffect, useRef, useState, type ReactElement, type ReactNode, type RefObject } from "react"
import { useMediaQuery } from "@/lib/use-media-query"
import { Dialog } from "@base-ui/react/dialog"
import { ReadingToolbar } from "@/components/design/reading-toolbar"
import { ReadingResultCard, type ReadingResult } from "@/components/design/reading-result"
import { Button } from "@/components/ui/button"
import { FallbackSearchList } from "@/components/design/fallback-search-list"
import { CatalogueHint } from "@/components/design/catalogue-hint"
import { SearchProgress, type SearchStage } from "@/components/design/search-progress"
import { EvidenceBadge } from "@/components/design/evidence-badge"
import type { EvidenceType } from "@/lib/claims"
import type { ReadingStages } from "@/lib/api"
import { sourceText } from "@/lib/format"
import { SHOW_DEBUG_SOURCES } from "@/lib/debug"
import { cn } from "@/lib/utils"

export type ReadingPaneState =
  | { kind: "searching"; stage: SearchStage }
  // A saved reading is being loaded: no search runs, so no search stage is shown.
  | { kind: "loading" }
  | { kind: "error"; message: string; onRetry: () => void }
  | { kind: "ready" }

export type ReadingPaneProps = {
  claimText: string
  evidence: EvidenceType
  recency?: string
  presentation: "inline" | "dialog"
  open: boolean
  // The claim the pane belongs to. On close, focus returns to its row (data-claim-id), which stays on the page.
  claimId?: string
  // Set on the copy of the pane that slides out after it closes: the content stays rendered while closed.
  exiting?: boolean
  onClose: () => void
  onSearchAgain: () => void
  libraryHref: string
  state: ReadingPaneState
  results: ReadingResult[]
  noRecords?: boolean
  fallbackQueries: string[]
  onToggleBookmark: (id: string) => void
  // Where the saved run's two replies came from. Undefined while no run is shown; null for a run saved before the sources were kept.
  stages?: ReadingStages | null
  onSearchAgainWithoutCache: () => void
}

// Where focus goes when the pane closes: the claim's row (it stays on the page; the Find reading button it held is
// replaced by the searching status while the pane is open). Without a row, the element that had focus when the pane
// opened, if it is still on the page; otherwise the masthead's breadcrumb link back to the list.
function returnFocusTarget(claimId: string | undefined, opener: HTMLElement | null): HTMLElement | null {
  if (claimId !== undefined) {
    const row = [...document.querySelectorAll<HTMLElement>("[data-claim-id]")].find((el) => el.dataset.claimId === claimId)
    if (row) return row
  }
  if (opener?.isConnected) return opener
  return document.querySelector<HTMLElement>('a[data-slot="breadcrumb-back"]')
}

// Moves focus to the close control when the pane opens. When it closes, focus moves to returnFocusTarget only if it was in
// the pane or nowhere (body or none): a control the user moved focus to while the pane was open keeps the focus. The
// opener is what had focus as the pane opened, unless that was body (Safari and Firefox do not focus a clicked button).
function useFocusHandoff(
  open: boolean,
  asideRef: RefObject<HTMLElement | null>,
  popupRef: RefObject<HTMLElement | null>,
  claimId: string | undefined,
) {
  useEffect(() => {
    if (!open) return
    const active = document.activeElement
    const opener = active instanceof HTMLElement && active !== document.body ? active : null
    // Whether focus is inside the pane, recorded as it moves. A phone dialog's element is not mounted when the pane opens
    // and is gone by the time it closes, so the check cannot be made at close time.
    let inPane = false
    const onFocusIn = (event: FocusEvent) => {
      inPane = event.target instanceof Element && event.target.closest('[aria-label="Reading"]') !== null
    }
    document.addEventListener("focusin", onFocusIn)
    closeControl(asideRef.current ?? popupRef.current)?.focus()
    return () => {
      document.removeEventListener("focusin", onFocusIn)
      const now = document.activeElement
      const nothingFocused = !now || now === document.body
      if (inPane || nothingFocused) returnFocusTarget(claimId, opener)?.focus()
    }
  }, [open, asideRef, popupRef, claimId])
}

const MAX_RESULTS = 5

// Which note, if any, explains a thin result set. The fallback list appears with it.
function thinResultNote(results: ReadingResult[], noRecords: boolean | undefined): string | null {
  if (noRecords) return "No OpenAlex records matched. Try these by hand."
  if (results.length === 0) return "No strong matches. Try these by hand."
  if (results.length < 2) return "Few strong matches. Try these by hand."
  return null
}

// The plan and select replies' sources for the shown run: from the cache or a fresh call, and when.
function StageSources({ stages }: { stages: ReadingStages | null }) {
  if (!SHOW_DEBUG_SOURCES) return null
  if (stages === null) return <p className="text-[12px] text-parchment-muted-ink">Source not recorded</p>
  return (
    <div className="flex flex-col gap-1 text-[12px] text-parchment-muted-ink">
      <p>{`Plan: ${sourceText(stages.plan)}`}</p>
      <p>{stages.select ? `Select: ${sourceText(stages.select)}` : "Select: not run, no candidates"}</p>
    </div>
  )
}

function PaneBody({
  claimText,
  evidence,
  recency,
  presentation,
  libraryHref,
  state,
  results,
  noRecords,
  fallbackQueries,
  onToggleBookmark,
  onClose,
  onSearchAgain,
  onSearchAgainWithoutCache,
  stages,
}: ReadingPaneProps) {
  const note = state.kind === "ready" ? thinResultNote(results, noRecords) : null
  const shown = state.kind === "ready" ? Math.min(results.length, MAX_RESULTS) : 0
  return (
    <div
      className={cn(
        "flex flex-col",
        // Pen (Reading pane): padding [24,24,36,24] and a 14 px gap on the inline pane; the dialog keeps its own spacing.
        presentation === "inline" ? "gap-[14px] px-6 pt-6 pb-9" : "gap-3 p-4",
      )}
    >
      <header className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-bold uppercase tracking-[1.35px] text-parchment-accent">READING</p>
          <ReadingToolbar onClose={onClose} />
        </div>
        <h2
          className={
            presentation === "dialog"
              ? "font-heading text-[30px] leading-[1.08] text-parchment-ink"
              : "font-heading text-[30px] leading-[1.08] text-parchment-ink"
          }
        >
          {claimText}
        </h2>
        <div className="flex items-center gap-2">
          <EvidenceBadge evidence={evidence} />
          {recency ? (
            <>
              <span data-slot="pane-divider" aria-hidden="true" className="inline-block h-3 w-px bg-parchment-rule" />
              <p className="text-[12px] text-parchment-muted-ink">{recency}</p>
            </>
          ) : null}
        </div>
      </header>
      <div className="flex items-center justify-between gap-2">
        {shown > 0 ? (
          <p className="text-[12px] font-bold text-parchment-accent">{`${shown} ${shown === 1 ? "match" : "matches"}`}</p>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={onSearchAgain}>Search again</Button>
          {SHOW_DEBUG_SOURCES ? (
            <Button variant="ghost" onClick={onSearchAgainWithoutCache}>Search again without cache</Button>
          ) : null}
        </div>
      </div>
      {state.kind === "searching" ? (
        <SearchProgress stage={state.stage} />
      ) : null}
      {state.kind === "loading" ? (
        <p role="status" className="text-[13px] text-parchment-muted-ink">Loading the reading…</p>
      ) : null}
      {state.kind === "ready" && stages !== undefined ? <StageSources stages={stages} /> : null}
      <CatalogueHint libraryHref={libraryHref} />
      {state.kind === "ready"
        ? results.slice(0, MAX_RESULTS).map((result) => (
            <ReadingResultCard key={result.id} {...result} onToggleBookmark={onToggleBookmark} />
          ))
        : null}
      {note ? (
        <>
          <p className="text-[14px] font-semibold text-parchment-ink">{note}</p>
          <FallbackSearchList queries={fallbackQueries} />
        </>
      ) : null}
      {state.kind === "error" ? (
        <div role="alert" className="flex flex-col items-start gap-2 text-[13px] text-parchment-destructive-ink">
          <p>{state.message}</p>
          <Button variant="outline" onClick={state.onRetry}>Try again</Button>
        </div>
      ) : null}
    </div>
  )
}

function closeControl(root: HTMLElement | null) {
  return root?.querySelector<HTMLElement>("[data-close-reading]") ?? null
}

export function ReadingPane(props: ReadingPaneProps) {
  const { presentation, open, exiting, onClose } = props
  const asideRef = useRef<HTMLElement>(null)
  const popupRef = useRef<HTMLDivElement>(null)
  useFocusHandoff(open, asideRef, popupRef, props.claimId)

  useEffect(() => {
    if (presentation !== "inline" || !open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [presentation, open, onClose])

  if (presentation === "dialog") {
    return (
      <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onClose() }}>
        <Dialog.Portal>
          <Dialog.Popup
            ref={popupRef}
            aria-label="Reading"
            aria-modal="true"
            className="fixed inset-0 z-50 flex h-dvh w-full flex-col overflow-y-auto bg-parchment-secondary-paper p-4"
            initialFocus={() => closeControl(popupRef.current)}
          >
            <PaneBody {...props} />
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    )
  }
  if (!open && !exiting) return null
  return (
    <aside ref={asideRef} aria-label="Reading" className="min-h-full bg-parchment-secondary-paper">
      <PaneBody {...props} />
    </aside>
  )
}

type ReadingWorkspaceProps = {
  // The source arguments: the back control and the source card. Always in the source column.
  source: ReactNode
  tree: ReactNode
  pane: ReactNode
  paneOpen: boolean
  presentation?: "inline" | "dialog"
}

// The removal timer for the closing pane: a little longer than the 300 ms slide, so the pane goes away even if
// transitionend never fires.
const PANE_TIMER_MS = 320

// The row has three children in this order, inline: the source track (0), the claim workspace (1) and the pane slot (2).
// The slot is always present inline, so the claim workspace keeps its slot and the claim tree is never remounted. The
// slot's width animates between 0 and the pane width, and the track between the source column width and the visible
// track width, so the claims (flex-1) take the remaining width and move continuously. The panel inside the slot slides
// with a transform. The track is clipped while it is open and while the pane is exiting, so the source card does not
// paint over the claims during the slide-out; the clip is dropped when the exit ends. On phone (dialog) the pane is
// portalled full screen, the slot is not rendered, and the source column stacks above the claims. Below 1024 px (lg) the
// inline row stacks the same way, with the source column above the claims and the pane below them: a 50% source column beside
// the claims' 360 px minimum cannot fit at 800 px with the sidebar open, so the row must not scroll sideways there.
// The widths come from pageLayouts through layoutClasses; the transition and the clip classes are literal here.
const WIDTH_TRANSITION = "transition-[width] duration-300 motion-reduce:transition-none"
export function ReadingWorkspace({ source, tree, pane, paneOpen, presentation = "inline" }: ReadingWorkspaceProps) {
  const inline = presentation === "inline"
  const open = paneOpen && inline
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)")
  // The last inline pane element shown: the closing copy of it slides out after the pane closes.
  const [lastPane, setLastPane] = useState<ReactNode>(null)
  const [wasOpen, setWasOpen] = useState(open)
  const [exiting, setExiting] = useState(false)
  // A close starts the slide-out (none under reduced motion, where the pane is removed at once, or when the presentation
  // is the dialog). A reopen cancels it.
  if (open !== wasOpen) {
    setWasOpen(open)
    setExiting(!open && inline && !reducedMotion)
  }
  if (open && lastPane !== pane) setLastPane(pane)
  useEffect(() => {
    if (!exiting) return
    const timer = setTimeout(() => setExiting(false), PANE_TIMER_MS)
    return () => clearTimeout(timer)
  }, [exiting])

  // The exiting copy keeps its props but is closed (open false, so the focus hand-back runs) and marked exiting, so
  // PaneBody-level rendering keeps it on screen while it slides out. Gated on inline so it never renders in the dialog.
  const showExit = exiting && inline && !paneOpen && isValidElement(lastPane)
  const exitingPane = showExit
    ? cloneElement(lastPane as ReactElement<ReadingPaneProps>, { open: false, exiting: true })
    : null

  const panelContent = open ? pane : exitingPane
  const slotVisible = inline
  return (
    <div className="@container flex items-stretch max-lg:flex-col lg:overflow-x-auto">
      <div
        data-slot="source-track"
        className={open
          ? `${layoutClasses("sourceVisibleTrack")} lg:shrink-0 lg:overflow-hidden ${WIDTH_TRANSITION}`
          : `${layoutClasses("sourceColumn", { part: "track" })} ${exiting && inline ? "lg:overflow-hidden " : ""}${WIDTH_TRANSITION}`}
      >
        {/* The sheet is the desktop column's fill. On phone the column is paper, and the sheet sits on the source card alone (Argument card, OJo6r). */}
        <div data-slot="source-column" className={cn(layoutClasses("sourceColumn"), inline && "bg-parchment-sheet")}>{source}</div>
      </div>
      <div data-slot="claim-workspace" className={layoutClasses("splitWorkspace", { presentation: inline ? "inline" : "dialog", open: paneOpen })}>{tree}</div>
      {slotVisible ? (
        <div
          data-slot="pane-slot"
          className={`${layoutClasses("splitWorkspace", { part: "slot", open })} ${WIDTH_TRANSITION}`}
          onTransitionEnd={(event) => {
            if (event.target === event.currentTarget) setExiting(false)
          }}
        >
          <div
            data-slot="pane-panel"
            inert={!open}
            className={`${layoutClasses("splitWorkspace", { part: "pane" })} transition-transform duration-300 motion-reduce:transition-none ${open ? "translate-x-0" : "translate-x-full"}`}
          >
            {panelContent}
          </div>
        </div>
      ) : null}
      {paneOpen && !inline ? pane : null}
    </div>
  )
}
