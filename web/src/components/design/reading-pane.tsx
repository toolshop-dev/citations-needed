import { layoutClasses } from "@/lib/page-layouts"
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react"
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

// Moves focus to the close control when the pane opens, and back to the
// element that had focus before it opened when the pane closes.
function useFocusHandoff(
  open: boolean,
  asideRef: RefObject<HTMLElement | null>,
  popupRef: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (!open) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeControl(asideRef.current ?? popupRef.current)?.focus()
    return () => opener?.focus()
  }, [open, asideRef, popupRef])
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
          <p className="text-[11px] font-bold uppercase tracking-wide text-parchment-accent">READING</p>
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
  const { presentation, open, onClose } = props
  const asideRef = useRef<HTMLElement>(null)
  const popupRef = useRef<HTMLDivElement>(null)
  useFocusHandoff(open, asideRef, popupRef)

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
  if (!open) return null
  return (
    <aside ref={asideRef} aria-label="Reading" className="bg-parchment-secondary-paper">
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

// The row holds three children in this order in every state: the source track, the claim workspace, and the pane (when
// it is open inline). The claim workspace keeps its slot, so opening or closing the pane never remounts the claim tree.
// Inline on desktop, the source column is 684 px; with the pane open it is clipped to a 446 px track, the claims fill
// the middle, and the 476 px pane slides in from the right (a transform, off under reduced motion). The track animates
// its width between 684 and 446, so the claims move with it. As a dialog (phone) the pane is portalled full screen, no
// column is reserved, and the source column stacks above the claims. On a narrow desktop the closed track may shrink
// (the claims keep at least 360 px) and the row scrolls rather than clips, so every control stays reachable.
// The track's widths are literal here (684 and 446, as layoutClasses("sourceVisibleTrack") gives for 446) so the animation
// classes sit beside them.
const TRACK_TRANSITION = "transition-[width] duration-300 motion-reduce:transition-none"
// How long the closing pane takes to slide out (the transition's duration); the removal timer runs a little longer, so
// the pane goes away even if transitionend never fires.
const PANE_EXIT_MS = 300
const PANE_TRANSITION = "transition-transform duration-300 motion-reduce:transition-none"

export function ReadingWorkspace({ source, tree, pane, paneOpen, presentation = "inline" }: ReadingWorkspaceProps) {
  const inline = presentation === "inline"
  const open = paneOpen && inline
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)")
  // The last inline pane shown, kept while it slides out after the pane closes.
  const [lastPane, setLastPane] = useState<ReactNode>(null)
  const [wasOpen, setWasOpen] = useState(open)
  const [exiting, setExiting] = useState(false)
  // A close starts the slide-out (none under reduced motion, where the pane is removed at once).
  if (open !== wasOpen) {
    setWasOpen(open)
    setExiting(!open && !reducedMotion)
  }
  if (open && lastPane !== pane) setLastPane(pane)
  useEffect(() => {
    if (!exiting) return
    const timer = setTimeout(() => setExiting(false), PANE_EXIT_MS + 20)
    return () => clearTimeout(timer)
  }, [exiting])

  const showExit = exiting && inline
  const trackOpen = open
  const trackClasses = trackOpen
    ? `${layoutClasses("sourceVisibleTrack")} md:min-w-0 md:shrink-0 md:overflow-hidden ${TRACK_TRANSITION}`
    : `md:w-[684px] md:min-w-0 md:shrink md:overflow-hidden ${TRACK_TRANSITION}`
  return (
    <div className="flex items-stretch max-md:flex-col md:overflow-x-auto">
      <div data-slot="source-track" className={trackClasses}>
        <div data-slot="source-column" className={layoutClasses("sourceColumn")}>{source}</div>
      </div>
      <div data-slot="claim-workspace" className={layoutClasses("splitWorkspace", { presentation: inline ? "inline" : "dialog" })}>{tree}</div>
      {open || showExit ? (
        <div
          className={`${layoutClasses("splitWorkspace", { part: "pane" })} ${PANE_TRANSITION} ${open ? "starting:translate-x-full" : "translate-x-full"}`}
          onTransitionEnd={(event) => {
            if (event.target === event.currentTarget) setExiting(false)
          }}
        >
          {open ? pane : lastPane}
        </div>
      ) : null}
      {paneOpen && !inline ? pane : null}
    </div>
  )
}
