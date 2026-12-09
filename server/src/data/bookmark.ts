import { and, desc, eq, sql } from 'drizzle-orm'
import { type Database, queryRows } from '../db/client.ts'
import { bookmark, bookmarkNote } from '../db/schema.ts'
import type { Candidate } from '../pipeline/find-reading.ts'
import { NotFoundError } from './errors.ts'

/**
 * Creates a bookmark only when the run and the work belong to this owner; otherwise throws NotFoundError.
 * The snapshot is stored as given, so it survives later edits or deletion of the run and claim.
 */
export async function createBookmark(
  db: Database,
  ownerId: number,
  runId: number,
  workId: number,
  snapshot: unknown,
): Promise<number> {
  const rows = await queryRows<{ id: number }>(db, sql`
    INSERT INTO bookmark (owner_id, run_id, work_id, snapshot_json)
    SELECT ${ownerId}::integer, r.id, w.id, ${JSON.stringify(snapshot)}::jsonb FROM run r
    JOIN work w ON w.owner_id = ${ownerId}::integer AND w.id = ${workId}::integer
    WHERE r.id = ${runId}::integer AND r.owner_id = ${ownerId}::integer
    RETURNING id`)
  if (rows.length === 0) throw new NotFoundError()
  return rows[0].id
}

/** What a bookmark keeps from its work and its claim, copied when it is saved. */
export type BookmarkSnapshot = {
  title: string
  url: string
  authors: string
  year: string
  venue: string
  access: string
  abstract: string
  doi: string | null
  openalexId: string
  claimText: string
  argumentTitle: string
}

/**
 * Bookmarks a work that a saved run surfaced. The snapshot is built here from the run's candidate, so the
 * client never supplies its text. Posting the same run and work again returns the existing bookmark's id.
 * Throws NotFoundError when the run is not this owner's, or the run did not surface the work.
 */
export async function createBookmarkForCandidate(
  db: Database,
  ownerId: number,
  runId: number,
  openalexId: string,
): Promise<number> {
  const [found] = await queryRows<{ workId: number; candidate: Candidate; claimText: string; argumentTitle: string }>(db, sql`
    SELECT rc.work_id AS "workId", rc.snapshot_json AS candidate, c.text AS "claimText", a.title AS "argumentTitle"
    FROM run_candidate rc
    JOIN work w ON w.id = rc.work_id
    JOIN run r ON r.id = rc.run_id
    JOIN claim c ON c.id = r.claim_id
    JOIN argument a ON a.id = c.argument_id
    WHERE rc.run_id = ${runId}::integer AND rc.owner_id = ${ownerId}::integer AND w.openalex_id = ${openalexId}
    ORDER BY rc.id
    LIMIT 1`)
  if (!found) throw new NotFoundError()

  const c = found.candidate
  const snapshot: BookmarkSnapshot = {
    title: c.title,
    url: c.url,
    authors: c.authors,
    year: c.year,
    venue: c.venue,
    access: c.accessLabel,
    abstract: c.abstract,
    doi: c.doi || null,
    openalexId: c.openalexId,
    claimText: found.claimText,
    argumentTitle: found.argumentTitle,
  }
  const inserted = await queryRows<{ id: number }>(db, sql`
    INSERT INTO bookmark (owner_id, run_id, work_id, snapshot_json)
    SELECT ${ownerId}::integer, ${runId}::integer, ${found.workId}::integer, ${JSON.stringify(snapshot)}::jsonb
    WHERE NOT EXISTS (
      SELECT 1 FROM bookmark b
      WHERE b.owner_id = ${ownerId}::integer AND b.run_id = ${runId}::integer AND b.work_id = ${found.workId}::integer)
    RETURNING id`)
  if (inserted.length > 0) return inserted[0].id

  const [existing] = await queryRows<{ id: number }>(db, sql`
    SELECT id FROM bookmark
    WHERE owner_id = ${ownerId}::integer AND run_id = ${runId}::integer AND work_id = ${found.workId}::integer
    ORDER BY id LIMIT 1`)
  return existing.id
}

/** Deletes the owner's bookmark. Throws NotFoundError, and deletes nothing, when it is not theirs. */
export async function deleteBookmark(db: Database, ownerId: number, id: number): Promise<void> {
  const deleted = await db
    .delete(bookmark)
    .where(and(eq(bookmark.id, id), eq(bookmark.ownerId, ownerId)))
    .returning({ id: bookmark.id })
  if (deleted.length === 0) throw new NotFoundError()
}

export const NOTE_MAX_CHARS = 2000

/** Adds a note to the owner's bookmark and returns its id. Throws NotFoundError when the bookmark is not theirs. */
export async function addBookmarkNote(db: Database, ownerId: number, bookmarkId: number, text: string): Promise<number> {
  const rows = await queryRows<{ id: number }>(db, sql`
    INSERT INTO bookmark_note (owner_id, bookmark_id, text)
    SELECT ${ownerId}::integer, b.id, ${text}::text FROM bookmark b
    WHERE b.id = ${bookmarkId}::integer AND b.owner_id = ${ownerId}::integer
    RETURNING id`)
  if (rows.length === 0) throw new NotFoundError()
  return rows[0].id
}

/** Deletes one note of the owner's bookmark. Throws NotFoundError, and deletes nothing, when it is not theirs. */
export async function deleteBookmarkNote(db: Database, ownerId: number, bookmarkId: number, noteId: number): Promise<void> {
  const deleted = await db
    .delete(bookmarkNote)
    .where(and(eq(bookmarkNote.id, noteId), eq(bookmarkNote.bookmarkId, bookmarkId), eq(bookmarkNote.ownerId, ownerId)))
    .returning({ id: bookmarkNote.id })
  if (deleted.length === 0) throw new NotFoundError()
}

/** The bookmark's notes, newest first. The caller has already checked that the bookmark is the owner's. */
export function listBookmarkNotes(db: Database, ownerId: number, bookmarkId: number) {
  return db
    .select({ id: bookmarkNote.id, text: bookmarkNote.text, savedAt: bookmarkNote.savedAt })
    .from(bookmarkNote)
    .where(and(eq(bookmarkNote.ownerId, ownerId), eq(bookmarkNote.bookmarkId, bookmarkId)))
    .orderBy(desc(bookmarkNote.savedAt), desc(bookmarkNote.id))
}

export const BOOKMARK_STATUSES = ['to_read', 'read', 'used', 'rejected'] as const
export type BookmarkStatus = (typeof BOOKMARK_STATUSES)[number]

export function isBookmarkStatus(value: unknown): value is BookmarkStatus {
  return typeof value === 'string' && (BOOKMARK_STATUSES as readonly string[]).includes(value)
}

/** Sets the owner's bookmark status. Throws NotFoundError, and changes nothing, when the bookmark is not theirs. */
export async function setBookmarkStatus(db: Database, ownerId: number, id: number, status: BookmarkStatus): Promise<void> {
  const updated = await db
    .update(bookmark)
    .set({ status })
    .where(and(eq(bookmark.id, id), eq(bookmark.ownerId, ownerId)))
    .returning({ id: bookmark.id })
  if (updated.length === 0) throw new NotFoundError()
}

const bookmarkColumns = {
  id: bookmark.id,
  ownerId: bookmark.ownerId,
  runId: bookmark.runId,
  workId: bookmark.workId,
  snapshot: bookmark.snapshotJson,
  status: bookmark.status,
  createdAt: bookmark.createdAt,
}

export function listBookmarks(db: Database, ownerId: number) {
  return db
    .select(bookmarkColumns)
    .from(bookmark)
    .where(eq(bookmark.ownerId, ownerId))
    .orderBy(desc(bookmark.createdAt), desc(bookmark.id))
}

export async function getBookmark(db: Database, ownerId: number, id: number) {
  const [found] = await db
    .select(bookmarkColumns)
    .from(bookmark)
    .where(and(eq(bookmark.ownerId, ownerId), eq(bookmark.id, id)))
  return found
}
