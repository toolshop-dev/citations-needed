// The server's JSON, typed as the screens use it. A failed request throws ApiError with the server's safe message and request ID.
import type { Recency } from "@/lib/claims"
import type { ArgumentSpan } from "@/lib/spans"
import type { CrossReference, Note, Passage, ProvenanceRecord } from "@/types/bookmarks"

// The most of a failed answer's body that is logged. The server's own message and request ID are logged in full.
const BODY_LOG_CHARS = 200

export class ApiError extends Error {
  readonly status: number
  // The server's safe message (the error field of its JSON answer), when it sent one.
  readonly serverMessage?: string
  // The request ID the server answered with: the requestId of its JSON answer, else the X-Request-Id header.
  readonly requestId?: string
  // The wait the server gave for a 429, in seconds; null when it gave none that is a whole number.
  readonly retryAfter?: number | null
  constructor(status: number, detail: { serverMessage?: string; requestId?: string; retryAfter?: number | null } = {}) {
    super(`request failed with HTTP ${status}`)
    this.name = "ApiError"
    this.status = status
    this.serverMessage = detail.serverMessage
    this.requestId = detail.requestId
    this.retryAfter = detail.retryAfter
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
  // The work's type label (for example "Journal article") and its OpenAlex citation count. Both are null for a
  // bookmark saved before they were kept, and for a work that had none.
  type: string | null
  citations: number | null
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

// Listeners told when an app call answers 401: the session has ended. Subscribed by the app while it is signed in.
type UnauthorizedListener = () => void
const unauthorizedListeners = new Set<UnauthorizedListener>()

export function onUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener)
  return () => {
    unauthorizedListeners.delete(listener)
  }
}

async function request(method: string, path: string, options: Options = {}): Promise<Response> {
  let res: Response
  try {
    res = await fetch(path, {
      method,
      headers: options.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    })
  } catch (error) {
    // No status or body arrived, so the path and the error name are all there is to log.
    if (!isAbort(error)) console.error(`request failed: ${method} ${path} (${error instanceof Error ? error.name : "non-error"})`)
    throw error
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "")
    const detail = failureDetail(text, res.headers.get("X-Request-Id"))
    console.error(
      `request failed: ${method} ${path} HTTP ${res.status}; server message: ${detail.serverMessage ?? "none"}; request ID: ${detail.requestId ?? "none"}; body: ${text.slice(0, BODY_LOG_CHARS)}`,
    )
    if (res.status === 401) for (const listener of unauthorizedListeners) listener()
    throw new ApiError(res.status, detail)
  }
  return res
}

// An aborted request is the screen moving on, not a failure to log.
function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError"
}

// The server's message and request ID from a failed answer. The body is the server's JSON; any other body has neither.
function failureDetail(text: string, headerId: string | null): { serverMessage?: string; requestId?: string } {
  let parsed: unknown = null
  try {
    parsed = JSON.parse(text)
  } catch {
    // Not JSON: fall through to the header.
  }
  const body = typeof parsed === "object" && parsed !== null ? (parsed as { error?: unknown; requestId?: unknown }) : {}
  const serverMessage = typeof body.error === "string" ? body.error : undefined
  const requestId = typeof body.requestId === "string" ? body.requestId : (headerId ?? undefined)
  return { serverMessage, requestId }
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

// The stage a running reading for a claim is in, or null when none is running. Answered by the server while the run is in flight.
export const getReadingProgress = (claimId: string, signal?: AbortSignal) =>
  call<{ stage: "planning" | "searching" | "selection" | null }>("GET", `/api/claims/${encodeURIComponent(claimId)}/reading/progress`, { signal })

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

// GET /api/bookmarks/export: every bookmark with its provenance and notes. The app saves it as a file and reads none of
// the entries, so they are left untyped.
export type BookmarkExport = { version: number; exportedAt: string; bookmarks: unknown[] }

export const exportBookmarks = () => call<BookmarkExport>("GET", "/api/bookmarks/export")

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

// Ends the session with the server's POST /logout (not under /api, and no JSON). The server answers with a redirect
// (to WorkOS end-session, or /login). With redirect "manual" the browser hands that redirect back as an opaque answer
// (type "opaqueredirect", status 0), which is success. Any other non-OK answer, and a network failure, rejects.
export async function signOut(): Promise<void> {
  const res = await fetch("/logout", { method: "POST", redirect: "manual" })
  if (!res.ok && res.type !== "opaqueredirect") throw new ApiError(res.status)
}

// The headless password sign-in (POST /api/sign-in). A 200 is signed in. A 403 email_verification_required is
// WorkOS asking for the email code: the answer carries the pending token and user ID the code step needs. Any other
// answer throws ApiError. This does not go through request(), which logs the body of a failure: the verification
// answer carries the token, and the request body carries the password, so neither is logged here.
export type SignInResult =
  | { status: "ok" }
  | { status: "verification"; pendingAuthenticationToken: string; userId: string }

export async function signInWithPassword(email: string, password: string): Promise<SignInResult> {
  const res = await fetch("/api/sign-in", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  })
  if (res.ok) return { status: "ok" }
  const text = await res.text().catch(() => "")
  const detail = failureDetail(text, res.headers.get("X-Request-Id"))
  if (res.status === 403 && detail.serverMessage === "email_verification_required") {
    const body = JSON.parse(text) as { pendingAuthenticationToken?: unknown; userId?: unknown }
    if (typeof body.pendingAuthenticationToken === "string" && typeof body.userId === "string") {
      return { status: "verification", pendingAuthenticationToken: body.pendingAuthenticationToken, userId: body.userId }
    }
  }
  throw new ApiError(res.status, res.status === 429 ? { ...detail, retryAfter: retryWait(text, res.headers.get("Retry-After")) } : detail)
}

// A wait in seconds from the body's retryAfter, else the Retry-After header: a non-negative whole number, else null.
function retryWait(text: string, header: string | null): number | null {
  const whole = (value: unknown): number | null => (typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null)
  let parsed: unknown = null
  try {
    parsed = JSON.parse(text)
  } catch {
    // Not JSON: the header is the only source.
  }
  const fromBody = typeof parsed === "object" && parsed !== null ? whole((parsed as { retryAfter?: unknown }).retryAfter) : null
  return fromBody ?? (header === null || header.trim() === "" ? null : whole(Number(header)))
}

// The second step: POST /api/sign-in/verify with the pending token and the six digits. Resolves when WorkOS accepts
// the code and the session cookie is set. A refused code rejects with ApiError whose serverMessage is invalid_code.
export async function verifySignInCode(pendingAuthenticationToken: string, code: string): Promise<void> {
  await call<{ status: "ok" }>("POST", "/api/sign-in/verify", { body: { pendingAuthenticationToken, code } })
}

// POST /api/sign-in/resend with no body: the server knows the user from the wos-pending cookie that the 403 set, and the
// browser sends that cookie on this same-origin request. A WorkOS rate limit rejects with ApiError status 429.
export async function resendSignInCode(): Promise<void> {
  await call<{ status: "sent" }>("POST", "/api/sign-in/resend")
}

// Asks the server to email a reset link. The server answers 200 for any well-formed email, existing or not, so a
// resolved call says nothing about the account. 429 (rate_limited) and 503 (unavailable) are thrown as ApiError.
export const requestPasswordReset = (email: string) => call<{ status: string }>("POST", "/api/password-reset", { body: { email } })

// Sets the new password with the token from the emailed link. 400 expired_or_used_link means the token is spent or
// expired; 400 weak_password means the server's rule refused the password.
export const confirmPasswordReset = (token: string, newPassword: string) =>
  call<{ status: string }>("POST", "/api/password-reset/confirm", { body: { token, newPassword } })
