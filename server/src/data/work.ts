import { sql } from 'drizzle-orm'
import type { Database } from '../db/client.ts'
import { work } from '../db/schema.ts'

/**
 * Inserts a work for this owner, or refreshes it when the OpenAlex ID is already stored. Returns the work id.
 * A different OpenAlex ID that reuses a DOI this owner already holds throws, because the DOI
 * index is not part of the conflict target.
 */
export async function upsertWork(
  db: Database,
  ownerId: number,
  openalexId: string,
  doi: string | null,
  title: string,
): Promise<number> {
  const [row] = await db
    .insert(work)
    .values({ ownerId, openalexId, doi, title, fetchedAt: sql`now()` })
    .onConflictDoUpdate({
      target: [work.ownerId, work.openalexId],
      set: {
        doi: sql`excluded.doi`,
        title: sql`excluded.title`,
        fetchedAt: sql`excluded.fetched_at`,
      },
    })
    .returning({ id: work.id })
  return row.id
}
