import { and, asc, eq, sql } from 'drizzle-orm'
import { type Database, queryRows } from '../db/client.ts'
import { argument } from '../db/schema.ts'
import { isStageSource, type StageSource } from '../pipeline/stage.ts'

export const TITLE_MAX = 120

/** The first non-blank line of the text, trimmed and cut to TITLE_MAX characters. */
export function argumentTitle(text: string): string {
  const line = text.split('\n').map((l) => l.trim()).find((l) => l.length > 0) ?? ''
  return Array.from(line).slice(0, TITLE_MAX).join('')
}

export async function createArgument(
  db: Database,
  ownerId: number,
  title: string,
  text: string,
): Promise<number> {
  const [row] = await db
    .insert(argument)
    .values({ ownerId, title, text })
    .returning({ id: argument.id })
  return row.id
}

export function listArguments(db: Database, ownerId: number) {
  return db
    .select({
      id: argument.id,
      ownerId: argument.ownerId,
      title: argument.title,
      text: argument.text,
      createdAt: argument.createdAt,
    })
    .from(argument)
    .where(eq(argument.ownerId, ownerId))
    .orderBy(asc(argument.id))
}

export type ArgumentSummary = {
  id: number
  title: string
  claimCount: number
  flaggedCount: number
  bookmarkCount: number
  updatedAt: Date
}

/**
 * The owner's arguments, most recently changed first. An argument changes when it is created or
 * when a claim is added to it. Flagged claims need support: their evidence is neither none nor holds.
 * Bookmarks count through the run they came from, so a bookmark whose run was deleted is not counted.
 */
export async function listArgumentSummaries(db: Database, ownerId: number): Promise<ArgumentSummary[]> {
  return queryRows<ArgumentSummary>(db, sql`
    SELECT a.id, a.title,
      (SELECT count(*)::int FROM claim c WHERE c.argument_id = a.id) AS "claimCount",
      (SELECT count(*)::int FROM claim c WHERE c.argument_id = a.id
        AND coalesce(c.evidence, 'none') NOT IN ('none', 'holds')) AS "flaggedCount",
      (SELECT count(*)::int FROM bookmark b
        JOIN run r ON r.id = b.run_id
        JOIN claim c ON c.id = r.claim_id
        WHERE c.argument_id = a.id) AS "bookmarkCount",
      greatest(a.created_at, (SELECT max(c.created_at) FROM claim c WHERE c.argument_id = a.id)) AS "updatedAt"
    FROM argument a
    WHERE a.owner_id = ${ownerId}::integer
    ORDER BY "updatedAt" DESC, a.id DESC`)
}

export async function getArgument(db: Database, ownerId: number, id: number) {
  const [found] = await db
    .select({
      id: argument.id,
      ownerId: argument.ownerId,
      title: argument.title,
      text: argument.text,
      structureSourceJson: argument.structureSourceJson,
      createdAt: argument.createdAt,
    })
    .from(argument)
    .where(and(eq(argument.ownerId, ownerId), eq(argument.id, id)))
  return found
}

/**
 * The structure stage source saved with an argument's claim tree, or null when none was recorded or the stored value
 * is not a stage source. Checked on read, so a malformed row never reaches the client.
 */
export function parseStructureSource(value: unknown): StageSource | null {
  return isStageSource(value) ? { cached: value.cached, calledAt: value.calledAt } : null
}
