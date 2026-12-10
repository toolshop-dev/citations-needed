import { and, asc, eq, sql } from 'drizzle-orm'
import { type Database, queryRows } from '../db/client.ts'
import { argument, claim } from '../db/schema.ts'
import type { StageSource } from '../pipeline/stage.ts'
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

/**
 * One claim of a structured outline, with the id the model gave it. sub_claims are the wording of the claims
 * this one supports; they are stored on the claim as search context, and each is also listed as a claim of its own.
 */
export type TreeClaim = {
  id: string
  text: string
  evidence: string
  note: string
  recency: string
  sub_claims: string[]
}

/**
 * Stores a flat claim outline under an argument the owner holds, in one transaction. Returns the stored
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
 * transaction. With a source, the structure stage source is saved on the argument in the same transaction, so the
 * argument view can say where the tree came from after a reload. If any write fails, none is kept. Returns the stored id for each model id.
 */
export function storeStructure(
  db: Database,
  ownerId: number,
  argumentId: number,
  text: string,
  claims: TreeClaim[],
  source?: StageSource,
): Promise<Map<string, number>> {
  return db.transaction(async (tx) => {
    const stored = await storeClaimTreeIn(tx, ownerId, argumentId, claims)
    await relocateSpansIn(tx, ownerId, argumentId, text)
    if (source) {
      await tx.update(argument).set({ structureSourceJson: source }).where(and(eq(argument.id, argumentId), eq(argument.ownerId, ownerId)))
    }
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

  const dbIdOf = new Map<string, number>()
  for (const c of claims) {
    const [row] = await tx
      .insert(claim)
      .values({
        ownerId,
        argumentId,
        text: c.text,
        evidence: c.evidence,
        note: c.note,
        recency: c.recency,
        subClaimTexts: c.sub_claims,
      })
      .returning({ id: claim.id })
    dbIdOf.set(c.id, row.id)
  }
  return dbIdOf
}

/** The claim, if this owner holds it. */
export async function getClaim(db: Database, ownerId: number, claimId: number) {
  const [found] = await db
    .select({
      id: claim.id,
      argumentId: claim.argumentId,
      text: claim.text,
      evidence: claim.evidence,
      note: claim.note,
      recency: claim.recency,
      subClaimTexts: claim.subClaimTexts,
    })
    .from(claim)
    .where(and(eq(claim.id, claimId), eq(claim.ownerId, ownerId)))
  return found
}

/**
 * The claims of an argument the owner holds, with their stored sub-claim texts, in stored order. Empty when the
 * argument has no claims or is not this owner's. The structure route reads it to answer a repeat with the stored tree.
 */
export function listClaimsWithSubClaims(db: Database, ownerId: number, argumentId: number) {
  return db
    .select({
      id: claim.id,
      text: claim.text,
      evidence: claim.evidence,
      note: claim.note,
      recency: claim.recency,
      subClaimTexts: claim.subClaimTexts,
    })
    .from(claim)
    .where(and(eq(claim.ownerId, ownerId), eq(claim.argumentId, argumentId)))
    .orderBy(asc(claim.id))
}

export type ClaimRow = {
  id: number
  text: string
  evidence: string | null
  note: string | null
  recency: string | null
  hasReading: boolean
}

/** The claims of an argument the owner holds, in stored order. hasReading is true when a run exists for the claim. */
export async function listClaims(db: Database, ownerId: number, argumentId: number): Promise<ClaimRow[]> {
  return queryRows<ClaimRow>(db, sql`
    SELECT c.id, c.text, c.evidence, c.note, c.recency,
      EXISTS (SELECT 1 FROM run r WHERE r.claim_id = c.id AND r.owner_id = c.owner_id) AS "hasReading"
    FROM claim c
    WHERE c.owner_id = ${ownerId}::integer AND c.argument_id = ${argumentId}::integer
    ORDER BY c.id`)
}
