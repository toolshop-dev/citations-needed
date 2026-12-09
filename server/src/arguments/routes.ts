// The arguments, reading and bookmarks routes. Each route checks the DB user first, so a request
// without credentials never reaches the data layer.
import express, { type NextFunction, type Request, type Response, type Router } from 'express'
import { argumentTitle, createArgument, getArgument, listArgumentSummaries } from '../data/argument.ts'
import {
  addBookmarkNote,
  createBookmarkForCandidate,
  crossReferencesFor,
  deleteBookmark,
  deleteBookmarkNote,
  getBookmark,
  isBookmarkStatus,
  listBookmarkNotes,
  listBookmarks,
  NOTE_MAX_CHARS,
  setBookmarkStatus,
  type BookmarkSnapshot,
} from '../data/bookmark.ts'
import { latestReadingForClaim } from '../data/candidate.ts'
import { listClaims } from '../data/claim.ts'
import { NotFoundError } from '../data/errors.ts'
import { getWorkUses } from '../data/work.ts'
import { basicAuth as verifyBasicAuth } from '../data/users.ts'
import type { Database } from '../db/client.ts'
import { toClaim } from '../pipeline/routes.ts'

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
function describeFailure(error: unknown): string {
  if (!(error instanceof Error)) return 'non-error'
  const code = (error as { code?: unknown }).code ?? (error.cause as { code?: unknown } | undefined)?.code
  return typeof code === 'string' ? `${error.name} ${code}` : error.name
}

function sendFailure(res: Response, error: unknown) {
  if (error instanceof NotFoundError) return sendNotFound(res)
  console.error(`arguments route failed: ${describeFailure(error)}`)
  res.status(500).json({ error: 'internal error' })
}

function isoDate(value: Date | string): string {
  return new Date(value).toISOString()
}

// A bookmark saved before status existed, or never changed, reads as To read.
function bookmarkBody(row: { id: number; runId: number | null; workId: number; status: string | null; createdAt: Date | string; snapshot: unknown }) {
  return {
    id: row.id,
    runId: row.runId,
    workId: row.workId,
    status: row.status ?? 'to_read',
    createdAt: isoDate(row.createdAt),
    ...(row.snapshot as BookmarkSnapshot),
  }
}

export function createArgumentsRouter({ db }: { db: Database }): Router {
  const router = express.Router()

  function owner(req: Request, res: Response, next: NextFunction) {
    verifyBasicAuth(db, req.headers.authorization)
      .then((ownerId) => {
        if (ownerId === undefined) {
          res.setHeader('WWW-Authenticate', 'Basic realm="citations-needed"')
          res.status(401).end()
          return
        }
        res.locals.ownerId = ownerId
        next()
      }, next)
  }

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
      res.json({
        id: found.id,
        title: found.title,
        text: found.text,
        claims: rows.map((row) => ({ ...toClaim(row), hasReading: row.hasReading })),
      })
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

  router.get('/bookmarks/:id', owner, async (req, res) => {
    const id = parseId(String(req.params.id))
    if (id === undefined) return sendNotFound(res)
    try {
      const ownerId = res.locals.ownerId as number
      const found = await getBookmark(db, ownerId, id)
      if (!found) return sendNotFound(res)
      const notes = await listBookmarkNotes(db, ownerId, id)
      const crossReferences = await crossReferencesFor(db, ownerId, found)
      res.json({
        ...bookmarkBody(found),
        notes: notes.map((n) => ({ id: n.id, text: n.text, savedAt: isoDate(n.savedAt) })),
        crossReferences,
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
