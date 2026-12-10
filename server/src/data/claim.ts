import { and, asc, eq, sql } from 'drizzle-orm'
import { type Database, queryRows } from '../db/client.ts'
import { argument, claim } from '../db/schema.ts'
import { NotFoundError } from './errors.ts'
import { relocateSpansIn } from './span.ts'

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

/** One claim of a structured tree, with the ids the model gave it. Parents must be listed in the same tree. */
export type TreeClaim = {
  id: string
  parent_id: string | null
  text: string
  evidence: string
  note: string
  recency: string
}

/**
 * Stores a claim tree under an argument the owner holds, in one transaction. Returns the stored
 * id for each model id. Throws NotFoundError, and writes nothing, when the argument is not this owner's.
 */
export function storeClaimTree(
  db: Database,
  ownerId: number,
  argumentId: number,
  claims: TreeClaim[],
): Promise<Map<string, number>> {
  return db.transaction((tx) => storeClaimTreeIn(tx, ownerId, argumentId, claims))
}

/**
 * Stores a structured tree and re-finds the argument's spans against the text the tree was built from, in one
 * transaction. If either write fails, neither is kept. Returns the stored id for each model id.
 */
export function storeStructure(
  db: Database,
  ownerId: number,
  argumentId: number,
  text: string,
  claims: TreeClaim[],
): Promise<Map<string, number>> {
  return db.transaction(async (tx) => {
    const stored = await storeClaimTreeIn(tx, ownerId, argumentId, claims)
    await relocateSpansIn(tx, ownerId, argumentId, text)
    return stored
  })
}

// The tree write, on the given transaction. Throws NotFoundError when the argument is not this owner's.
async function storeClaimTreeIn(
  tx: Database,
  ownerId: number,
  argumentId: number,
  claims: TreeClaim[],
): Promise<Map<string, number>> {
  const [owned] = await tx
    .select({ id: argument.id })
    .from(argument)
    .where(and(eq(argument.id, argumentId), eq(argument.ownerId, ownerId)))
  if (!owned) throw new NotFoundError()

  const rows: Array<{ modelId: string; dbId: number; claim: TreeClaim }> = []
  for (const c of claims) {
    const [row] = await tx
      .insert(claim)
      .values({ ownerId, argumentId, text: c.text, evidence: c.evidence, note: c.note, recency: c.recency })
      .returning({ id: claim.id })
    rows.push({ modelId: c.id, dbId: row.id, claim: c })
  }
  // Parents are linked once every row exists, so the order of the list does not matter.
  const dbIdOf = new Map(rows.map((r) => [r.modelId, r.dbId]))
  for (const r of rows) {
    const parentId = r.claim.parent_id === null ? undefined : dbIdOf.get(r.claim.parent_id)
    if (parentId !== undefined) await tx.update(claim).set({ parentId }).where(eq(claim.id, r.dbId))
  }
  return dbIdOf
}

/** The claim, if this owner holds it. */
export async function getClaim(db: Database, ownerId: number, claimId: number) {
  const [found] = await db
    .select({
      id: claim.id,
      argumentId: claim.argumentId,
      parentId: claim.parentId,
      text: claim.text,
      evidence: claim.evidence,
      note: claim.note,
      recency: claim.recency,
    })
    .from(claim)
    .where(and(eq(claim.id, claimId), eq(claim.ownerId, ownerId)))
  return found
}

/** Texts of the claim's direct sub-claims, in stored order, at most limit of them. */
export async function listChildClaimTexts(
  db: Database,
  ownerId: number,
  claimId: number,
  limit: number,
): Promise<string[]> {
  const rows = await db
    .select({ text: claim.text })
    .from(claim)
    .where(and(eq(claim.ownerId, ownerId), eq(claim.parentId, claimId)))
    .orderBy(asc(claim.id))
    .limit(limit)
  return rows.map((r) => r.text)
}

export type ClaimRow = {
  id: number
  parentId: number | null
  text: string
  evidence: string | null
  note: string | null
  recency: string | null
  hasReading: boolean
}

/** The claims of an argument the owner holds, in stored order. hasReading is true when a run exists for the claim. */
export async function listClaims(db: Database, ownerId: number, argumentId: number): Promise<ClaimRow[]> {
  return queryRows<ClaimRow>(db, sql`
    SELECT c.id, c.parent_id AS "parentId", c.text, c.evidence, c.note, c.recency,
      EXISTS (SELECT 1 FROM run r WHERE r.claim_id = c.id AND r.owner_id = c.owner_id) AS "hasReading"
    FROM claim c
    WHERE c.owner_id = ${ownerId}::integer AND c.argument_id = ${argumentId}::integer
    ORDER BY c.id`)
}
