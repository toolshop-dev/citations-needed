import { and, asc, desc, eq, isNotNull, sql } from 'drizzle-orm'
import type { Database } from '../db/client.ts'
import { argument, bookmark, claim, work, workLink } from '../db/schema.ts'

/**
 * Stores a work for this owner and returns its id. A work is keyed on its DOI first: when this owner
 * already holds the DOI, that row is the work and its id is returned, whatever OpenAlex id it was first
 * stored with. Its title and fetch time are refreshed only when that row's OpenAlex id is the candidate's;
 * a title is never written across OpenAlex ids. Otherwise the OpenAlex id is the key: a repeated id refreshes
 * its row, and a new id inserts one. A null DOI never clears a stored DOI.
 */
export async function upsertWork(
  db: Database,
  ownerId: number,
  openalexId: string,
  doi: string | null,
  title: string,
): Promise<number> {
  if (doi !== null) {
    const [held] = await db
      .select({ id: work.id, openalexId: work.openalexId })
      .from(work)
      .where(and(eq(work.ownerId, ownerId), eq(work.doi, doi)))
    if (held) {
      if (held.openalexId === openalexId) {
        await db.update(work).set({ title, fetchedAt: sql`now()` }).where(eq(work.id, held.id))
      }
      return held.id
    }
  }
  const [row] = await db
    .insert(work)
    .values({ ownerId, openalexId, doi, title, fetchedAt: sql`now()` })
    .onConflictDoUpdate({
      target: [work.ownerId, work.openalexId],
      set: {
        doi: sql`coalesce(excluded.doi, ${work.doi})`,
        title: sql`excluded.title`,
        fetchedAt: sql`excluded.fetched_at`,
      },
    })
    .returning({ id: work.id })
  return row.id
}

export type WorkUses = {
  id: number
  title: string
  doi: string | null
  openalexId: string
  arguments: { id: number; title: string }[]
  claims: { id: number; text: string; argumentId: number; argumentTitle: string }[]
  bookmarks: { id: number; claimText: string; argumentTitle: string; createdAt: Date | string }[]
}

/**
 * The owner's work with every use of it: the claims whose reading returned it (and the arguments they belong to),
 * and the bookmarks of it. Every join checks the owner. Returns undefined when the work is not this owner's.
 */
export async function getWorkUses(db: Database, ownerId: number, workId: number): Promise<WorkUses | undefined> {
  const [found] = await db
    .select({ id: work.id, title: work.title, doi: work.doi, openalexId: work.openalexId })
    .from(work)
    .where(and(eq(work.id, workId), eq(work.ownerId, ownerId)))
  if (!found) return undefined

  const claims = await db
    .select({ id: claim.id, text: claim.text, argumentId: argument.id, argumentTitle: argument.title })
    .from(workLink)
    .innerJoin(claim, and(eq(claim.id, workLink.claimId), eq(claim.ownerId, ownerId)))
    .innerJoin(argument, and(eq(argument.id, claim.argumentId), eq(argument.ownerId, ownerId)))
    .where(and(eq(workLink.workId, workId), eq(workLink.ownerId, ownerId), isNotNull(workLink.claimId)))
    .orderBy(asc(claim.id))

  const bookmarks = await db
    .select({ id: bookmark.id, snapshot: bookmark.snapshotJson, createdAt: bookmark.createdAt })
    .from(workLink)
    .innerJoin(bookmark, and(eq(bookmark.id, workLink.bookmarkId), eq(bookmark.ownerId, ownerId)))
    .where(and(eq(workLink.workId, workId), eq(workLink.ownerId, ownerId), isNotNull(workLink.bookmarkId)))
    .orderBy(desc(bookmark.createdAt), desc(bookmark.id))

  const argumentsById = new Map<number, { id: number; title: string }>()
  for (const row of claims) argumentsById.set(row.argumentId, { id: row.argumentId, title: row.argumentTitle })

  return {
    ...found,
    arguments: [...argumentsById.values()],
    claims,
    bookmarks: bookmarks.map((row) => {
      const snapshot = row.snapshot as { claimText: string; argumentTitle: string }
      return { id: row.id, claimText: snapshot.claimText, argumentTitle: snapshot.argumentTitle, createdAt: row.createdAt }
    }),
  }
}
