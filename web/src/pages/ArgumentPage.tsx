import { useEffect, useRef, useState } from "react"
import { ChevronRightIcon } from "lucide-react"
import { ClaimTree } from "@/components/design/claim-tree"
import { ReadingPane, ReadingWorkspace, type ReadingPaneState } from "@/components/design/reading-pane"
import type { SearchStage } from "@/components/design/search-progress"
import { PassageLinker } from "@/components/design/passage-linker"
import { Masthead } from "@/components/design/sticky-masthead"
import { SourceArgumentCard } from "@/components/design/source-argument-card"
import { StructuringProgress } from "@/components/design/structuring-progress"
import { Button } from "@/components/ui/button"
import { buildClaimList, findClaim } from "@/lib/claim-tree"
import {
  ApiError,
  type ArgumentDetail,
  type BookmarkRecord,
  type Candidate,
  type StageSource,
  createBookmark,
  createSpan,
  deleteBookmark,
  findReading,
  getArgument,
  getReadingProgress,
  getSavedReading,
  linkSpan,
  type ReadingRun,
  structureArgument,
} from "@/lib/api"
import { RECENCY_LABELS, type Claim } from "@/lib/claims"
import { libraryHref, resultsFrom } from "@/lib/reading"
import { sourceText } from "@/lib/format"
import { SHOW_DEBUG_SOURCES } from "@/lib/debug"
import type { PassageRange } from "@/lib/spans"
import { usePhone } from "@/lib/use-media-query"
import { hashHref } from "@/lib/router"

type Props = {
  id: string
  structure: boolean
  // A claim named by the link (#/arguments/:id?claim=:claimId): its row is scrolled into view, and no search starts.
  claimId?: string
  bookmarks: BookmarkRecord[]
  onBookmarksChanged: () => void
}

type View =
  | { kind: "loading" }
  | { kind: "load-error" }
  | { kind: "structuring"; argument: ArgumentDetail }
  | { kind: "structure-error"; argument: ArgumentDetail }
  | { kind: "no-claims"; argument: ArgumentDetail }
  // structureSource is where the claim tree came from: the structure call made in this visit, or the source saved with a loaded argument.
  | { kind: "ready"; argument: ArgumentDetail; claims: Claim[]; savedIds: string[]; structureSource?: StageSource }

// detail is what a failed reading says about itself: the server's message and the request ID. Empty when there is none.
// stage is the reading stage a searching pane is in: planning until the server reports another.
type Pane = { claimId: string; status: "loading" | "searching" | "ready" | "error"; reading?: ReadingRun; detail?: string; stage?: SearchStage } | null

// How often the page asks the server which stage a running reading is in.
const PROGRESS_INTERVAL_MS = 800

// The server's message and request ID from a failed call, as the pane shows them. Other failures have neither.
function failureDetail(error: unknown): string {
  if (!(error instanceof ApiError)) return ""
  const parts: string[] = []
  if (error.serverMessage) parts.push(`Server message: ${error.serverMessage}.`)
  if (error.requestId) parts.push(`Request ID: ${error.requestId}.`)
  return parts.join(" ")
}

// Pen (Argument / Claims status): "6 claims · 5 need evidence". A claim needs evidence unless it holds as stated.
function claimCountLine(claims: Claim[]): string {
  const needEvidence = claims.filter((c) => c.evidence !== "holds").length
  return `${claims.length} ${claims.length === 1 ? "claim" : "claims"} · ${needEvidence} need evidence`
}

export function ArgumentPage({ id, structure, claimId, bookmarks, onBookmarksChanged }: Props) {
  const [view, setView] = useState<View>({ kind: "loading" })
  const [attempt, setAttempt] = useState(0)
  const [pane, setPane] = useState<Pane>(null)
  // At phone width the reading pane is a full-screen dialog; wider, it sits beside the claim tree.
  const presentation = usePhone() ? "dialog" : "inline"
  const [readingIds, setReadingIds] = useState<string[]>([])
  const [bookmarkError, setBookmarkError] = useState<string | null>(null)
  // The passage the user selected and has not yet linked, with the state of its link request.
  const [passage, setPassage] = useState<(PassageRange & { quote: string }) | null>(null)
  const [linking, setLinking] = useState(false)
  const [linkError, setLinkError] = useState<string | null>(null)
  const latest = useRef(0)
  const inFlight = useRef<AbortController | null>(null)

  // Structuring is one request: the view shows it until the tree comes back. bypassCache makes a fresh model call.
  const runStructure = (argument: ArgumentDetail, bypassCache = false) => {
    const token = ++latest.current
    setView({ kind: "structuring", argument })
    structureArgument(id, { bypassCache }).then(
      ({ claims, stage }) => {
        if (latest.current !== token) return
        // Zero claims from the structure call is a real answer; it is not a failure to retry.
        if (claims.length === 0) setView({ kind: "no-claims", argument })
        else setView({ kind: "ready", argument, ...buildClaimList(claims), structureSource: stage })
      },
      () => {
        if (latest.current === token) setView({ kind: "structure-error", argument })
      },
    )
  }

  useEffect(() => {
    const token = ++latest.current
    const controller = new AbortController()
    setView({ kind: "loading" })
    getArgument(id, controller.signal).then(
      (argument) => {
        if (latest.current !== token) return
        if (argument.claims.length > 0) {
          setView({ kind: "ready", argument, ...buildClaimList(argument.claims), structureSource: argument.structureSource ?? undefined })
        } else if (structure) {
          // The URL flag is spent once structuring starts, so a reload does not run it again.
          history.replaceState(null, "", `#/arguments/${id}`)
          runStructure(argument)
        } else {
          // No claims and no run in progress (a reload after the flag was spent, or a failed run):
          // offer to run structuring again, rather than claiming the argument has no claims.
          setView({ kind: "structure-error", argument })
        }
      },
      () => {
        if (latest.current === token) setView({ kind: "load-error" })
      },
    )
    return () => controller.abort()
    // Only the argument id and the retry counter start a load; structure is read once, at mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, attempt])

  // The claim named by the link is scrolled into view once the list is shown.
  useEffect(() => {
    if (!claimId || view.kind !== "ready") return
    const row = [...document.querySelectorAll<HTMLElement>("[data-claim-id]")].find((el) => el.dataset.claimId === claimId)
    row?.scrollIntoView({ block: "center" })
  }, [claimId, view.kind])

  // While a pane is searching, ask the server for the stage about every PROGRESS_INTERVAL_MS. Stops when the search ends,
  // the pane closes or the page unmounts. A failed or empty reply keeps the last stage.
  const searchingClaimId = pane?.status === "searching" ? pane.claimId : null
  useEffect(() => {
    if (searchingClaimId === null) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const controller = new AbortController()
    const poll = async () => {
      // The search this request belongs to. A reply from an earlier search (Search again starts a new one) is ignored.
      const search = latest.current
      try {
        const { stage } = await getReadingProgress(searchingClaimId, controller.signal)
        if (!stopped && stage && search === latest.current) {
          setPane((current) => (current?.status === "searching" && current.claimId === searchingClaimId ? { ...current, stage } : current))
        }
      } catch {
        // Ignored: the pane keeps the stage it has.
      }
      if (!stopped) timer = setTimeout(poll, PROGRESS_INTERVAL_MS)
    }
    void poll()
    return () => {
      stopped = true
      controller.abort()
      clearTimeout(timer)
    }
  }, [searchingClaimId])

  // The route is bleed (see App.tsx), so each state pads itself on phone, the loading and error states included.
  if (view.kind === "loading") {
    return (
      <div className="max-md:px-5">
        <p role="status" className="text-sm text-parchment-muted-ink">Loading the argument…</p>
      </div>
    )
  }
  if (view.kind === "load-error") {
    return (
      <div className="max-md:px-5">
        <Failure message="Could not load this argument." onRetry={() => setAttempt((n) => n + 1)} />
      </div>
    )
  }

  const argument = view.argument
  const savedIds = view.kind === "ready" ? view.savedIds : []
  const claims = view.kind === "ready" ? view.claims : []
  const savedSet = new Set([...savedIds, ...readingIds])
  const claim = pane ? findClaim(claims, pane.claimId) : undefined

  // load gets markSearching, which switches a loading pane to the search stages once a search really starts.
  const startSearch = (
    claimId: string,
    load: (signal: AbortSignal, markSearching: () => void) => Promise<ReadingRun>,
    { loading = false }: { loading?: boolean } = {},
  ) => {
    inFlight.current?.abort()
    const controller = new AbortController()
    inFlight.current = controller
    const token = ++latest.current
    setPane({ claimId, status: loading ? "loading" : "searching", stage: "planning" })
    const markSearching = () => {
      if (latest.current === token) setPane({ claimId, status: "searching", stage: "planning" })
    }
    load(controller.signal, markSearching).then(
      (reading) => {
        if (latest.current !== token) return
        setPane({ claimId, status: "ready", reading })
        setReadingIds((ids) => (ids.includes(claimId) ? ids : [...ids, claimId]))
      },
      (error: unknown) => {
        if (latest.current === token) setPane({ claimId, status: "error", detail: failureDetail(error) })
      },
    )
  }

  const openReading = (claimId: string) => {
    if (!savedSet.has(claimId)) return startSearch(claimId, (signal) => findReading(claimId, signal))
    // A saved reading is only loaded: the search stages show once a fresh find-reading POST starts.
    startSearch(
      claimId,
      async (signal, markSearching) => {
        const saved = await getSavedReading(claimId, signal)
        if (saved) return saved
        markSearching()
        return findReading(claimId, signal)
      },
      { loading: true },
    )
  }

  const closePane = () => {
    latest.current++
    inFlight.current?.abort()
    setPane(null)
  }

  const isSaved = (reading: ReadingRun) => (candidate: Candidate) =>
    bookmarks.some((b) => b.runId === reading.runId && b.openalexId === candidate.openalexId)

  // Two requests: the span over the range (the server returns the existing span when there is one), then the link.
  // If the second fails, the span stays with no link; the user can link it again.
  const linkPassage = async (claimId: string) => {
    if (!passage) return
    setLinking(true)
    setLinkError(null)
    try {
      const { id: spanId } = await createSpan(id, passage.start, passage.end)
      await linkSpan(spanId, { claimId: Number(claimId) })
      // The spans are read again without leaving the page: the highlight and the lists follow the stored links.
      const fresh = await getArgument(id)
      setView((v) => (v.kind === "ready" ? { ...v, argument: { ...v.argument, spans: fresh.spans ?? [] } } : v))
      setPassage(null)
    } catch {
      setLinkError("Could not link this passage. Try again.")
    } finally {
      setLinking(false)
    }
  }

  const toggleBookmark = async (candidateId: string) => {
    const reading = pane?.reading
    const candidate = reading?.selected.find((s) => s.item.id === candidateId)?.item
    if (!reading || !candidate) return
    const saved = bookmarks.find((b) => b.runId === reading.runId && b.openalexId === candidate.openalexId)
    setBookmarkError(null)
    try {
      if (saved) await deleteBookmark(saved.id)
      else await createBookmark(reading.runId, candidate.openalexId)
      onBookmarksChanged()
    } catch {
      setBookmarkError("Could not change the bookmark. Try again.")
    }
  }

  const paneState: ReadingPaneState | null = !pane
    ? null
    : pane.status === "loading"
      ? { kind: "loading" }
      : pane.status === "searching"
        ? { kind: "searching", stage: pane.stage ?? "planning" }
        : pane.status === "error"
          ? { kind: "error", message: [ "Could not find reading: the catalogue did not respond.", pane.detail ].filter(Boolean).join(" "), onRetry: () => claim && openReading(claim.id) }
          : { kind: "ready" }

  const reading = pane?.reading
  const treeNode = view.kind === "ready" ? (
    <ClaimTree
      claims={claims}
      selectedClaimId={pane?.claimId ?? null}
      searchingClaimId={pane?.status === "searching" ? pane.claimId : null}
      onFindReading={openReading}
    />
  ) : null

  // The phone structuring progress box sits inside the source card (Argument · Structuring · Phone, Pubpl). On desktop it
  // is in the claims column instead.
  const phone = presentation === "dialog"

  // The source column: the source argument card. The way back to the list is the masthead's breadcrumb.
  const sourceNode = (
    <SourceArgumentCard
      text={argument.text}
      spans={argument.spans}
      onPassageSelected={view.kind === "ready" ? (selected) => { setPassage(selected); setLinkError(null) } : undefined}
      presentation={presentation}
      footer={phone && view.kind === "structuring" ? <StructuringProgress /> : undefined}
    />
  )

  // The claims column: the passage linker, the claims status and the claim tree.
  const claimColumn = (
    <>
      {view.kind === "ready" && passage ? (
        <PassageLinker
          quote={passage.quote}
          claims={claims.map((c) => ({ id: c.id, text: c.text }))}
          busy={linking}
          error={linkError}
          onLink={linkPassage}
          onClear={() => {
            setPassage(null)
            setLinkError(null)
          }}
        />
      ) : null}

      <section aria-label="Claims" className="flex flex-col gap-3">
        <h2 className="font-heading text-[31px] leading-[1.08] text-parchment-ink">Claims</h2>
        {view.kind === "structuring" && !phone ? <StructuringProgress /> : null}
        {view.kind === "structuring" ? <p className="text-[14px] text-parchment-muted-ink">Structuring…</p> : null}
        {view.kind === "structure-error" ? (
          // The retry bypasses the cache: a reply stored for this argument is the one that failed, or none was stored.
          <Failure message="Could not structure this argument. Your text is still here." onRetry={() => runStructure(argument, true)} />
        ) : null}
        {view.kind === "no-claims" ? (
          <p className="text-[14px] text-parchment-muted-ink">No claims were found. Try adding more detail to the argument.</p>
        ) : null}
        {view.kind === "ready" ? (
          <>
            <p className="text-[13px] text-parchment-muted-ink">{claimCountLine(claims)}</p>
            {SHOW_DEBUG_SOURCES && view.structureSource ? <p className="text-[12px] text-parchment-muted-ink">{sourceText(view.structureSource)}</p> : null}
            {bookmarkError ? (
              <p role="alert" className="text-[13px] text-parchment-destructive-ink">{bookmarkError}</p>
            ) : null}
            {treeNode}
          </>
        ) : null}
      </section>
    </>
  )

  return (
    <article>
      {/* The page masthead: the breadcrumb back to the list, and the argument's stored title. On phone, while a reading is open,
          the reading takes the page (the pen's Argument · Reading results · Phone): Argument > Reading, titled with the claim. */}
      {claim && presentation === "dialog" ? (
        <Masthead
          title={claim.text}
          size="text-[27px] font-medium leading-[1.08]"
          inset="px-5 md:px-10"
          spacing="gap-[5px] py-3 md:pt-5 md:pb-[18px]"
          breadcrumbs={
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[12px]">
              <button type="button" onClick={closePane} className="text-[12px] font-medium text-parchment-accent">
                Argument
              </button>
              <ChevronRightIcon aria-hidden="true" className="size-3 text-parchment-muted-ink" />
              <span className="text-[12px] font-semibold text-parchment-ink">Reading</span>
            </nav>
          }
        />
      ) : (
        <Masthead
          title={argument.title}
          size="text-[30px] font-medium leading-[1.08] md:text-[38px]"
          inset="px-5 md:px-10"
          spacing="gap-[5px] py-3 md:pt-5 md:pb-[18px]"
          breadcrumbs={
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[12px]">
              <a href={hashHref("/arguments")} data-slot="breadcrumb-back" className="text-[12px] font-medium text-parchment-accent">
                Arguments
              </a>
              <ChevronRightIcon aria-hidden="true" className="size-3 text-parchment-muted-ink" />
              <span className="text-[12px] font-semibold text-parchment-ink">Argument</span>
            </nav>
          }
        />
      )}
      {/* The shell's side padding is not applied to this route (it is bleed, so the masthead rule runs edge to edge), so the workspace takes it on phone. */}
      <div className="max-md:px-5">
        <ReadingWorkspace
          paneOpen={pane !== null && claim !== undefined}
          presentation={presentation}
          source={sourceNode}
          tree={claimColumn}
          pane={
            pane && claim && paneState ? (
              <ReadingPane
                claimText={claim.text}
                claimId={claim.id}
                evidence={claim.evidence}
                recency={claim.recency ? RECENCY_LABELS[claim.recency] : undefined}
                presentation={presentation}
                open
                onClose={closePane}
                onSearchAgain={() => startSearch(pane.claimId, (signal) => findReading(pane.claimId, signal))}
                onSearchAgainWithoutCache={() =>
                  startSearch(pane.claimId, (signal) => findReading(pane.claimId, signal, { bypassCache: true }))
                }
                stages={reading ? reading.stages : undefined}
                libraryHref={libraryHref(claim.text)}
                state={paneState}
                results={reading ? resultsFrom(reading, isSaved(reading)) : []}
                noRecords={reading ? reading.candidates.length === 0 : false}
                fallbackQueries={reading?.fallbackSearches ?? []}
                onToggleBookmark={toggleBookmark}
              />
            ) : null
          }
        />
      </div>
    </article>
  )
}

function Failure({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-2">
      <p role="alert" className="text-[14px] text-parchment-destructive-ink">{message}</p>
      <Button variant="outline" onClick={onRetry}>Try again</Button>
    </div>
  )
}
