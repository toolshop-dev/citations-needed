import { and, asc, eq, sql } from 'drizzle-orm'
import { type Database, queryRows } from '../db/client.ts'
import { bookmark } from '../db/schema.ts'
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
    .orderBy(asc(bookmark.id))
}

export async function getBookmark(db: Database, ownerId: number, id: number) {
  const [found] = await db
    .select(bookmarkColumns)
    .from(bookmark)
    .where(and(eq(bookmark.ownerId, ownerId), eq(bookmark.id, id)))
  return found
}
