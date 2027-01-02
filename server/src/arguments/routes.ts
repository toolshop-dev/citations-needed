// The arguments, reading and bookmarks routes. Each route checks the DB user first, so a request
// without credentials never reaches the data layer.
import express, { type NextFunction, type Request, type Response, type Router } from 'express'
import { argumentTitle, createArgument, getArgument, listArgumentSummaries, parseStructureSource } from '../data/argument.ts'
import {
  addBookmarkNote,
  argumentIdOfBookmark,
  createBookmarkForCandidate,
  crossReferencesFor,
  deleteBookmark,
  deleteBookmarkNote,
  getBookmark,
  isBookmarkStatus,
  listBookmarkNotes,
  listBookmarks,
  NOTE_MAX_CHARS,
  notesByBookmark,
  setBookmarkStatus,
  type BookmarkSnapshot,
} from '../data/bookmark.ts'
import { latestReadingForClaim } from '../data/candidate.ts'
import { listClaims } from '../data/claim.ts'
import { NotFoundError } from '../data/errors.ts'
import { getWorkUses } from '../data/work.ts'
import { createSpan, linkSpanToBookmark, linkSpanToClaim, listSpans, passagesFor } from '../data/span.ts'
import { requireOwner } from '../auth.ts'
import type { Database } from '../db/client.ts'
import { toClaimFields } from '../pipeline/routes.ts'
import { logger } from '../log.ts'

const MAX_ROW_ID = 2_147_483_647

// Digits only, as the pipeline routes read ids.
function parseId(raw: string): number | undefined {
  if (!/^\d{1,10}$/.test(raw)) return undefined
  const id = Number(raw)
  return id >= 1 && id <= MAX_ROW_ID ? id : undefined
}

function sendNotFound(res: Response) {
  res.status(404).json({ error: 'not found' })
}

// The log names the error kind and its database code only. A driver message carries the query
// parameters, which are the user's argument text, so the message is never logged.
function describeFailure(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) return { errorName: 'non-error' }
  const code = (error as { code?: unknown }).code ?? (error.cause as { code?: unknown } | undefined)?.code
  return { errorName: error.name, code: typeof code === 'string' ? code : undefined }
}

function sendFailure(res: Response, error: unknown) {
  if (error instanceof NotFoundError) return sendNotFound(res)
  logger.error('arguments route failed', describeFailure(error))
  res.status(500).json({ error: 'internal error' })
}

function isoDate(value: Date | string): string {
  return new Date(value).toISOString()
}

// A bookmark saved before status existed, or never changed, reads as To read.
function bookmarkBody(row: { id: number; runId: number | null; workId: number; status: string | null; createdAt: Date | string; snapshot: unknown }) {
  const snapshot = row.snapshot as BookmarkSnapshot
  return {
    id: row.id,
    runId: row.runId,
    workId: row.workId,
    status: row.status ?? 'to_read',
    createdAt: isoDate(row.createdAt),
    ...snapshot,
    // A bookmark saved before these were kept has no key for them. They read as null, as a work with none does.
    type: snapshot.type ?? null,
    citations: snapshot.citations ?? null,
  }
}

// Raised when a field is removed, renamed or changes meaning, so a reader can tell which shape it has. Adding a field
// does not raise it: a reader of the previous version ignores the new one.
const EXPORT_VERSION = 1

// One bookmark in the export file. Row ids of runs and works mean nothing outside this database, so they are left out.
function exportBody(row: Parameters<typeof bookmarkBody>[0], notes: Array<{ text: string; savedAt: Date | string }>) {
  const { runId: _runId, workId: _workId, ...body } = bookmarkBody(row)
  return {
    ...body,
    provenance: body.provenance ?? null,
    notes: notes.map((n) => ({ text: n.text, savedAt: isoDate(n.savedAt) })),
  }
}

export function createArgumentsRouter({ db }: { db: Database }): Router {
  const router = express.Router()

  // The gate in app.ts resolves the owner once per request; this checks that it was set.
  const owner = requireOwner

  router.get('/arguments', owner, async (_req, res) => {
    try {
      const rows = await listArgumentSummaries(db, res.locals.ownerId as number)
      res.json(rows.map((r) => ({ ...r, updatedAt: isoDate(r.updatedAt) })))
    } catch (error) {
      sendFailure(res, error)
    }
  })

  router.post('/arguments', owner, express.json(), async (req, res) => {
    const text = (req.body as { text?: unknown } | undefined)?.text
    if (typeof text !== 'string' || text.trim() === '') {
      res.status(400).json({ error: 'text is required' })
      return
    }
    // Postgres text cannot hold a NUL byte, so the insert would fail; say so as the client's error.
    if (text.includes('\u0000')) {
      res.status(400).json({ error: 'text must not contain NUL bytes' })
      return
    }
    try {
      const id = await createArgument(db, res.locals.ownerId as number, argumentTitle(text), text)
      res.status(201).json({ id })
    } catch (error) {
      sendFailure(res, error)
    }
  })

  router.get('/arguments/:id', owner, async (req, res) => {
    const argumentId = parseId(String(req.params.id))
    if (argumentId === undefined) return sendNotFound(res)
    try {
      const ownerId = res.locals.ownerId as number
      const found = await getArgument(db, ownerId, argumentId)
      if (!found) return sendNotFound(res)
      const rows = await listClaims(db, ownerId, argumentId)
      const spans = await listSpans(db, ownerId, argumentId)
      res.json({
        id: found.id,
        title: found.title,
        text: found.text,
        claims: rows.map((row) => ({ ...toClaimFields(row), hasReading: row.hasReading })),
        spans,
        structureSource: parseStructureSource(found.structureSourceJson),
      })
    } catch (error) {
      sendFailure(res, error)
    }
  })

  // A span is a range of the argument's text. The range is UTF-16 offsets; a range outside the text is the client's error.
  router.post('/arguments/:id/spans', owner, express.json(), async (req, res) => {
    const argumentId = parseId(String(req.params.id))
    if (argumentId === undefined) return sendNotFound(res)
    const body = (req.body ?? {}) as { start?: unknown; end?: unknown }
    if (!Number.isSafeInteger(body.start) || !Number.isSafeInteger(body.end)) {
      res.status(400).json({ error: 'start and end must be whole numbers' })
      return
    }
    try {
      const id = await createSpan(db, res.locals.ownerId as number, argumentId, body.start as number, body.end as number)
      res.status(201).json({ id })
    } catch (error) {
      if (error instanceof RangeError) {
        res.status(400).json({ error: 'the range is outside the argument text' })
        return
      }
      sendFailure(res, error)
    }
  })

  // Links a span to one claim or one bookmark the owner holds. Exactly one of claimId and bookmarkId is required.
  router.post('/spans/:id/links', owner, express.json(), async (req, res) => {
    const spanId = parseId(String(req.params.id))
    if (spanId === undefined) return sendNotFound(res)
    const body = (req.body ?? {}) as { claimId?: unknown; bookmarkId?: unknown }
    const claimId = typeof body.claimId === 'number' && Number.isInteger(body.claimId) ? body.claimId : undefined
    const bookmarkId = typeof body.bookmarkId === 'number' && Number.isInteger(body.bookmarkId) ? body.bookmarkId : undefined
    const valid = (claimId !== undefined && bookmarkId === undefined) || (claimId === undefined && bookmarkId !== undefined)
    if (!valid || (claimId ?? bookmarkId ?? 0) < 1 || (claimId ?? bookmarkId ?? 0) > MAX_ROW_ID) {
      res.status(400).json({ error: 'give exactly one of claimId and bookmarkId' })
      return
    }
    try {
      const ownerId = res.locals.ownerId as number
      if (claimId !== undefined) await linkSpanToClaim(db, ownerId, spanId, claimId)
      else await linkSpanToBookmark(db, ownerId, spanId, bookmarkId as number)
      res.status(204).end()
    } catch (error) {
      sendFailure(res, error)
    }
  })

  router.get('/claims/:id/reading', owner, async (req, res) => {
    const claimId = parseId(String(req.params.id))
    if (claimId === undefined) return sendNotFound(res)
    try {
      const reading = await latestReadingForClaim(db, res.locals.ownerId as number, claimId)
      if (!reading) return sendNotFound(res)
      res.json(reading)
    } catch (error) {
      sendFailure(res, error)
    }
  })

  router.get('/works/:id', owner, async (req, res) => {
    const workId = parseId(String(req.params.id))
    if (workId === undefined) return sendNotFound(res)
    try {
      const found = await getWorkUses(db, res.locals.ownerId as number, workId)
      if (!found) return sendNotFound(res)
      res.json({ ...found, bookmarks: found.bookmarks.map((b) => ({ ...b, createdAt: isoDate(b.createdAt) })) })
    } catch (error) {
      sendFailure(res, error)
    }
  })

  router.post('/bookmarks', owner, express.json(), async (req, res) => {
    const body = (req.body ?? {}) as { runId?: unknown; openalexId?: unknown }
    const runId = typeof body.runId === 'number' && Number.isInteger(body.runId) && body.runId >= 1 && body.runId <= MAX_ROW_ID
      ? body.runId
      : undefined
    const openalexId = typeof body.openalexId === 'string' && body.openalexId.trim() !== '' ? body.openalexId.trim() : undefined
    if (runId === undefined || openalexId === undefined) {
      res.status(400).json({ error: 'runId and openalexId are required' })
      return
    }
    try {
      const id = await createBookmarkForCandidate(db, res.locals.ownerId as number, runId, openalexId)
      res.status(201).json({ id })
    } catch (error) {
      sendFailure(res, error)
    }
  })

  router.get('/bookmarks', owner, async (_req, res) => {
    try {
      const rows = await listBookmarks(db, res.locals.ownerId as number)
      res.json(rows.map(bookmarkBody))
    } catch (error) {
      sendFailure(res, error)
    }
  })

  // Registered before /bookmarks/:id, which would otherwise read "export" as an id.
  router.get('/bookmarks/export', owner, async (_req, res) => {
    try {
      const ownerId = res.locals.ownerId as number
      const rows = await listBookmarks(db, ownerId)
      const notes = await notesByBookmark(db, ownerId)
      res.json({
        version: EXPORT_VERSION,
        exportedAt: new Date().toISOString(),
        bookmarks: rows.map((row) => exportBody(row, notes.get(row.id) ?? [])),
      })
    } catch (error) {
      sendFailure(res, error)
    }
  })

  router.get('/bookmarks/:id', owner, async (req, res) => {
    const id = parseId(String(req.params.id))
    if (id === undefined) return sendNotFound(res)
    try {
      const ownerId = res.locals.ownerId as number
      const found = await getBookmark(db, ownerId, id)
      if (!found) return sendNotFound(res)
      const notes = await listBookmarkNotes(db, ownerId, id)
      const crossReferences = await crossReferencesFor(db, ownerId, found)
      const argumentId = await argumentIdOfBookmark(db, ownerId, id)
      const passages = await passagesFor(db, ownerId, id)
      res.json({
        ...bookmarkBody(found),
        notes: notes.map((n) => ({ id: n.id, text: n.text, savedAt: isoDate(n.savedAt) })),
        crossReferences,
        argumentId,
        passages,
      })
    } catch (error) {
      sendFailure(res, error)
    }
  })

  router.patch('/bookmarks/:id', owner, express.json(), async (req, res) => {
    const id = parseId(String(req.params.id))
    if (id === undefined) return sendNotFound(res)
    const status = (req.body as { status?: unknown } | undefined)?.status
    if (!isBookmarkStatus(status)) {
      res.status(400).json({ error: 'status must be to_read, read, used or rejected' })
      return
    }
    try {
      const ownerId = res.locals.ownerId as number
      await setBookmarkStatus(db, ownerId, id, status)
      const found = await getBookmark(db, ownerId, id)
      if (!found) return sendNotFound(res)
      res.json(bookmarkBody(found))
    } catch (error) {
      sendFailure(res, error)
    }
  })

  router.post('/bookmarks/:id/notes', owner, express.json(), async (req, res) => {
    const id = parseId(String(req.params.id))
    if (id === undefined) return sendNotFound(res)
    const text = (req.body as { text?: unknown } | undefined)?.text
    if (typeof text !== 'string' || text.trim() === '') {
      res.status(400).json({ error: 'text is required' })
      return
    }
    // Postgres text cannot hold a NUL byte, so the insert would fail; say so as the client's error.
    if (text.includes('\u0000')) {
      res.status(400).json({ error: 'text must not contain NUL bytes' })
      return
    }
    if ([...text].length > NOTE_MAX_CHARS) {
      res.status(400).json({ error: `text must be ${NOTE_MAX_CHARS} characters or fewer` })
      return
    }
    try {
      const noteId = await addBookmarkNote(db, res.locals.ownerId as number, id, text)
      res.status(201).json({ id: noteId })
    } catch (error) {
      sendFailure(res, error)
    }
  })

  router.delete('/bookmarks/:id/notes/:noteId', owner, async (req, res) => {
    const id = parseId(String(req.params.id))
    const noteId = parseId(String(req.params.noteId))
    if (id === undefined || noteId === undefined) return sendNotFound(res)
    try {
      await deleteBookmarkNote(db, res.locals.ownerId as number, id, noteId)
      res.status(204).end()
    } catch (error) {
      sendFailure(res, error)
    }
  })

  router.delete('/bookmarks/:id', owner, async (req, res) => {
    const id = parseId(String(req.params.id))
    if (id === undefined) return sendNotFound(res)
    try {
      await deleteBookmark(db, res.locals.ownerId as number, id)
      res.status(204).end()
    } catch (error) {
      sendFailure(res, error)
    }
  })

  // A body that is not JSON, or too large, is the client's error. Its text is not sent back.
  router.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if ((error as { status?: unknown }).status === 400) return res.status(400).json({ error: 'invalid JSON' })
    if ((error as { status?: unknown }).status === 413) return res.status(413).json({ error: 'payload too large' })
    sendFailure(res, error)
  })

  return router
}
