import { and, desc, eq, sql } from 'drizzle-orm'
import { type Database, queryRows } from '../db/client.ts'
import { bookmark, workLink } from '../db/schema.ts'
import type { Candidate } from '../pipeline/find-reading.ts'
import { NotFoundError } from './errors.ts'

/**
 * Creates a bookmark only when the run and the work belong to this owner; otherwise throws NotFoundError.
 * The snapshot is stored as given, so it survives later edits or deletion of the run and claim.
 */
export function createBookmark(
  db: Database,
  ownerId: number,
  runId: number,
  workId: number,
  snapshot: unknown,
): Promise<number> {
  return db.transaction(async (tx) => {
    const rows = await queryRows<{ id: number }>(tx, sql`
      INSERT INTO bookmark (owner_id, run_id, work_id, snapshot_json)
      SELECT ${ownerId}::integer, r.id, w.id, ${JSON.stringify(snapshot)}::jsonb FROM run r
      JOIN work w ON w.owner_id = ${ownerId}::integer AND w.id = ${workId}::integer
      WHERE r.id = ${runId}::integer AND r.owner_id = ${ownerId}::integer
      RETURNING id`)
    if (rows.length === 0) throw new NotFoundError()
    await linkBookmark(tx, ownerId, rows[0].id, workId)
    return rows[0].id
  })
}

// A bookmark links to its work once; a repeated link is ignored.
function linkBookmark(db: Database, ownerId: number, bookmarkId: number, workId: number) {
  return db.insert(workLink).values({ ownerId, workId, bookmarkId }).onConflictDoNothing()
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
 * Bookmarks a candidate that a saved run surfaced. The snapshot is built here from the run's candidate, so the
 * client never supplies its text. The candidate is matched by the OpenAlex id in its saved snapshot, because
 * the work row may hold another OpenAlex id that shares the DOI. Each candidate of a run has its own bookmark,
 * even when candidates share a DOI and so share a work; posting the same candidate again returns the existing
 * bookmark's id. Throws NotFoundError when the run is not this owner's, or the run did not surface the candidate.
 */
export function createBookmarkForCandidate(
  db: Database,
  ownerId: number,
  runId: number,
  openalexId: string,
): Promise<number> {
  return db.transaction(async (tx) => {
    const [found] = await queryRows<{ workId: number; candidate: Candidate; claimText: string; argumentTitle: string }>(tx, sql`
      SELECT rc.work_id AS "workId", rc.snapshot_json AS candidate, c.text AS "claimText", a.title AS "argumentTitle"
      FROM run_candidate rc
      JOIN run r ON r.id = rc.run_id
      JOIN claim c ON c.id = r.claim_id
      JOIN argument a ON a.id = c.argument_id
      WHERE rc.run_id = ${runId}::integer AND rc.owner_id = ${ownerId}::integer
        AND rc.snapshot_json->>'openalexId' = ${openalexId}
      ORDER BY rc.id
      LIMIT 1`)
    if (!found) throw new NotFoundError()
    const bookmarkId = await saveCandidateBookmark(tx, ownerId, runId, found)
    await linkBookmark(tx, ownerId, bookmarkId, found.workId)
    return bookmarkId
  })
}

async function saveCandidateBookmark(
  db: Database,
  ownerId: number,
  runId: number,
  found: { workId: number; candidate: Candidate; claimText: string; argumentTitle: string },
): Promise<number> {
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
      WHERE b.owner_id = ${ownerId}::integer AND b.run_id = ${runId}::integer
        AND b.snapshot_json->>'openalexId' = ${c.openalexId})
    RETURNING id`)
  if (inserted.length > 0) return inserted[0].id

  const [existing] = await queryRows<{ id: number }>(db, sql`
    SELECT id FROM bookmark
    WHERE owner_id = ${ownerId}::integer AND run_id = ${runId}::integer
      AND snapshot_json->>'openalexId' = ${c.openalexId}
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

const bookmarkColumns = {
  id: bookmark.id,
  ownerId: bookmark.ownerId,
  runId: bookmark.runId,
  workId: bookmark.workId,
  snapshot: bookmark.snapshotJson,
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
