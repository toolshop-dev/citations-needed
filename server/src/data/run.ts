import { and, eq, sql } from 'drizzle-orm'
import { type Database, queryRows } from '../db/client.ts'
import { run } from '../db/schema.ts'
import { NotFoundError } from './errors.ts'

/** Creates a run only when the claim belongs to this owner; otherwise throws NotFoundError. */
export async function createRun(
  db: Database,
  ownerId: number,
  claimId: number,
  queries: string[],
): Promise<number> {
  const rows = await queryRows<{ id: number }>(db, sql`
    INSERT INTO run (owner_id, claim_id, queries_json)
    SELECT ${ownerId}::integer, c.id, ${JSON.stringify(queries)}::jsonb FROM claim c
    WHERE c.id = ${claimId}::integer AND c.owner_id = ${ownerId}::integer
    RETURNING id`)
  if (rows.length === 0) throw new NotFoundError()
  return rows[0].id
}

export async function deleteRun(db: Database, ownerId: number, runId: number): Promise<void> {
  const deleted = await db
    .delete(run)
    .where(and(eq(run.id, runId), eq(run.ownerId, ownerId)))
    .returning({ id: run.id })
  if (deleted.length === 0) throw new NotFoundError()
}
