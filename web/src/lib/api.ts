// The server's JSON, typed as the screens use it. Errors carry the status only, never the body.
import type { Recency } from "@/lib/claims"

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
  parent_id: string | null
  text: string
  evidence: ServerEvidence
  note: string
  recency: Recency | "either"
  hasReading?: boolean
}

export type ArgumentDetail = { id: number; title: string; text: string; claims: ServerClaim[] }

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

// The Reading shape the pipeline returns, with the run it was saved under.
export type ReadingRun = {
  runId: number
  queries: string[]
  candidates: Candidate[]
  // alsoSurfacedFor: the texts of the owner's other claims whose runs surfaced the same work.
  selected: { item: Candidate; why: string; alsoSurfacedFor: string[] }[]
  fallbackSearches: string[]
}

export type BookmarkRecord = {
  id: string
  runId: number | null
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

export const structureArgument = (id: string) =>
  call<ServerClaim[]>("POST", `/api/arguments/${encodeURIComponent(id)}/structure`)

export const findReading = (claimId: string, signal?: AbortSignal) =>
  call<ReadingRun>("POST", `/api/claims/${encodeURIComponent(claimId)}/reading`, { signal })

// The saved reading for a claim, or null when none has been found yet.
export async function getSavedReading(claimId: string, signal?: AbortSignal): Promise<ReadingRun | null> {
  try {
    return await call<ReadingRun>("GET", `/api/claims/${encodeURIComponent(claimId)}/reading`, { signal })
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null
    throw error
  }
}

export async function listBookmarks(): Promise<BookmarkRecord[]> {
  const rows = await call<Array<Omit<BookmarkRecord, "id"> & { id: number }>>("GET", "/api/bookmarks")
  return rows.map((row) => ({ ...row, id: String(row.id) }))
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
