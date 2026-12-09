import { and, eq, sql } from 'drizzle-orm'
import { type Database, queryRows } from '../db/client.ts'
import { claim } from '../db/schema.ts'
import { NotFoundError } from './errors.ts'

/** Creates a claim only when the argument belongs to this owner; otherwise throws NotFoundError. */
export async function createClaim(
  db: Database,
  ownerId: number,
  argumentId: number,
  text: string,
): Promise<number> {
  const rows = await queryRows<{ id: number }>(db, sql`
    INSERT INTO claim (owner_id, argument_id, text)
    SELECT ${ownerId}::integer, a.id, ${text}::text FROM argument a
    WHERE a.id = ${argumentId}::integer AND a.owner_id = ${ownerId}::integer
    RETURNING id`)
  if (rows.length === 0) throw new NotFoundError()
  return rows[0].id
}

export async function updateClaimText(
  db: Database,
  ownerId: number,
  claimId: number,
  text: string,
): Promise<void> {
  const updated = await db
    .update(claim)
    .set({ text })
    .where(and(eq(claim.id, claimId), eq(claim.ownerId, ownerId)))
    .returning({ id: claim.id })
  if (updated.length === 0) throw new NotFoundError()
}

export async function deleteClaim(db: Database, ownerId: number, claimId: number): Promise<void> {
  const deleted = await db
    .delete(claim)
    .where(and(eq(claim.id, claimId), eq(claim.ownerId, ownerId)))
    .returning({ id: claim.id })
  if (deleted.length === 0) throw new NotFoundError()
}
