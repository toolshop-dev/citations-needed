// The server's JSON, typed as the screens use it. Errors carry the status only, never the body.
import type { Recency } from "@/lib/claims"
import type { ArgumentSpan } from "@/lib/spans"
import type { CrossReference, Note, Passage, ProvenanceRecord } from "@/types/bookmarks"

export class ApiError extends Error {
  readonly status: number
  constructor(status: number) {
    super(`request failed with HTTP ${status}`)
    this.name = "ApiError"
    this.status = status
  }
}

export type ArgumentSummary = {
  id: number
  title: string
  claimCount: number
  flaggedCount: number
  bookmarkCount: number
  updatedAt: string
}

export type ServerEvidence = "statistic" | "source" | "counterargument" | "assumption" | "logic_gap" | "none"

export type ServerClaim = {
  id: string
  text: string
  evidence: ServerEvidence
  note: string
  recency: Recency | "either"
  hasReading?: boolean
}

// structureSource is the stage source saved with the claim tree; null when none was recorded.
export type ArgumentDetail = {
  id: number
  title: string
  text: string
  claims: ServerClaim[]
  spans?: ArgumentSpan[]
  structureSource: StageSource | null
}

export type Candidate = {
  id: string
  type: string
  title: string
  authors: string
  year: string
  venue: string
  citations: number | null
  abstract: string
  url: string
  doi: string
  accessLabel: string
  openalexId: string
}

// Where a model reply came from: a cache hit, or a fresh call. calledAt is when the model was called; for a cache hit, the time of that original call.
export type StageSource = { cached: boolean; calledAt: string }

// The sources of a run's two model replies. select is null when there were no candidates to select from.
export type ReadingStages = { plan: StageSource; select: StageSource | null }

// The Reading shape the pipeline returns, with the run it was saved under. stages is null for a run saved before the sources were kept.
export type ReadingRun = {
  runId: number
  queries: string[]
  candidates: Candidate[]
  // alsoSurfacedFor: the texts of the owner's other claims whose runs surfaced the same work.
  selected: { item: Candidate; why: string; alsoSurfacedFor: string[] }[]
  fallbackSearches: string[]
  stages: ReadingStages | null
}

// The structure route's answer: the claims, and where the structure reply came from.
export type StructureResult = { claims: ServerClaim[]; stage: StageSource }

// The query string that asks a pipeline route to skip the model cache and store a fresh reply in its place.
const bypassQuery = (bypassCache: boolean | undefined) => (bypassCache ? "?bypassCache=true" : "")

// The status values the server stores. The screens show their labels (see lib/bookmark-view.ts).
export type ServerBookmarkStatus = "to_read" | "read" | "used" | "rejected"

// One row of GET /api/bookmarks, with ids as strings.
export type BookmarkRecord = {
  id: string
  runId: number | null
  // The work the bookmark is of; absent only in data saved before the server reported it.
  workId?: number
  openalexId: string
  title: string
  url: string
  authors: string
  year: string
  venue: string
  access: string
  abstract: string
  doi: string | null
  claimText: string
  argumentTitle: string
  createdAt: string
  status: ServerBookmarkStatus
  provenance: ProvenanceRecord | null
}

// GET /api/bookmarks/:id: the row plus its notes (newest first) and cross-references.
export type BookmarkDetailRecord = BookmarkRecord & {
  notes: Note[]
  crossReferences: CrossReference
  // The argument the bookmark was found in, or null when its run is gone.
  argumentId: number | null
  passages: Passage[]
}

type Options = { body?: unknown; signal?: AbortSignal }

async function request(method: string, path: string, options: Options = {}): Promise<Response> {
  const res = await fetch(path, {
    method,
    headers: options.body === undefined ? undefined : { "Content-Type": "application/json" },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
  })
  if (!res.ok) throw new ApiError(res.status)
  return res
}

async function call<T>(method: string, path: string, options?: Options): Promise<T> {
  return (await request(method, path, options)).json() as Promise<T>
}

export const listArguments = (signal?: AbortSignal) => call<ArgumentSummary[]>("GET", "/api/arguments", { signal })

export const createArgument = (text: string) => call<{ id: number }>("POST", "/api/arguments", { body: { text } })

export const getArgument = (id: string, signal?: AbortSignal) =>
  call<ArgumentDetail>("GET", `/api/arguments/${encodeURIComponent(id)}`, { signal })

// Makes a span over [start, end) of the argument's text. The server answers the id of the span over that range, existing or new.
export const createSpan = (argumentId: string, start: number, end: number) =>
  call<{ id: number }>("POST", `/api/arguments/${encodeURIComponent(argumentId)}/spans`, { body: { start, end } })

// Links a span to a claim or to a bookmark. The server answers no body.
export async function linkSpan(spanId: number, target: { claimId: number } | { bookmarkId: number }): Promise<void> {
  await request("POST", `/api/spans/${spanId}/links`, { body: target })
}

// Structures the argument. bypassCache makes a fresh model call and replaces the cached reply.
export const structureArgument = (id: string, options: { bypassCache?: boolean } = {}) =>
  call<StructureResult>("POST", `/api/arguments/${encodeURIComponent(id)}/structure${bypassQuery(options.bypassCache)}`)

// Finds reading for a claim. bypassCache makes fresh model calls and replaces the cached replies.
export const findReading = (claimId: string, signal?: AbortSignal, options: { bypassCache?: boolean } = {}) =>
  call<ReadingRun>("POST", `/api/claims/${encodeURIComponent(claimId)}/reading${bypassQuery(options.bypassCache)}`, { signal })

// The saved reading for a claim, or null when none has been found yet.
export async function getSavedReading(claimId: string, signal?: AbortSignal): Promise<ReadingRun | null> {
  try {
    return await call<ReadingRun>("GET", `/api/claims/${encodeURIComponent(claimId)}/reading`, { signal })
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null
    throw error
  }
}

// A work the owner holds, with every use of it: the arguments and claims whose reading returned it, and its bookmarks.
export type WorkDetail = {
  id: number
  title: string
  doi: string | null
  openalexId: string
  arguments: { id: number; title: string }[]
  claims: { id: number; text: string; argumentId: number; argumentTitle: string }[]
  bookmarks: { id: number; claimText: string; argumentTitle: string; createdAt: string }[]
}

export const getWork = (id: string, signal?: AbortSignal) =>
  call<WorkDetail>("GET", `/api/works/${encodeURIComponent(id)}`, { signal })

export async function listBookmarks(): Promise<BookmarkRecord[]> {
  const rows = await call<Array<Omit<BookmarkRecord, "id" | "provenance"> & { id: number; provenance?: ProvenanceRecord }>>(
    "GET",
    "/api/bookmarks",
  )
  return rows.map((row) => ({ ...row, id: String(row.id), provenance: row.provenance ?? null }))
}

type ServerNote = { id: number; text: string; savedAt: string }
type ServerDetail = Omit<BookmarkRecord, "id" | "provenance"> & {
  id: number
  provenance?: ProvenanceRecord
  argumentId: number | null
  passages: Array<Omit<Passage, "id"> & { id: number }>
  notes: ServerNote[]
  crossReferences: {
    surfacedFor: CrossReference["surfacedFor"]
    otherBookmarks: Array<{ id: number; claimText: string }>
  }
}

export async function getBookmark(id: string, signal?: AbortSignal): Promise<BookmarkDetailRecord> {
  const row = await call<ServerDetail>("GET", `/api/bookmarks/${encodeURIComponent(id)}`, { signal })
  return {
    ...row,
    id: String(row.id),
    provenance: row.provenance ?? null,
    argumentId: row.argumentId ?? null,
    passages: (row.passages ?? []).map((p) => ({ ...p, id: String(p.id) })),
    notes: row.notes.map((n) => ({ id: String(n.id), text: n.text, savedAt: n.savedAt })),
    crossReferences: {
      surfacedFor: row.crossReferences.surfacedFor,
      otherBookmarks: row.crossReferences.otherBookmarks.map((b) => ({ id: String(b.id), claimText: b.claimText })),
    },
  }
}

export const setBookmarkStatus = (id: string, status: ServerBookmarkStatus) =>
  call<unknown>("PATCH", `/api/bookmarks/${encodeURIComponent(id)}`, { body: { status } })

export const addBookmarkNote = (id: string, text: string) =>
  call<{ id: number }>("POST", `/api/bookmarks/${encodeURIComponent(id)}/notes`, { body: { text } })

export async function deleteBookmarkNote(id: string, noteId: string): Promise<void> {
  await request("DELETE", `/api/bookmarks/${encodeURIComponent(id)}/notes/${encodeURIComponent(noteId)}`)
}

export const createBookmark = (runId: number, openalexId: string) =>
  call<{ id: number }>("POST", "/api/bookmarks", { body: { runId, openalexId } })

export async function deleteBookmark(id: string): Promise<void> {
  await request("DELETE", `/api/bookmarks/${encodeURIComponent(id)}`)
}

export type Stage = "structure" | "plan" | "select"
export type StageChoice = { model: string; effort: "low" | "medium" | "high" }
export type SettingsResponse = { stages: Record<Stage, StageChoice>; models: string[] }

export const getSettings = () => call<SettingsResponse>("GET", "/api/settings")

export const saveStageChoice = (stage: Stage, choice: StageChoice) =>
  call<StageChoice>("PUT", `/api/settings/${stage}`, { body: choice })
