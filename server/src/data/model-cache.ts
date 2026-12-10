import { createHash } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import type { Database } from '../db/client.ts'
import { modelCache } from '../db/schema.ts'

/**
 * The cache key for one model call: a sha256 hex of the model, the effort and the full input text, joined by
 * newlines. The input is hashed whole, so a prompt that differs by one character is a different key.
 */
export function cacheKey(model: string, effort: string, input: string): string {
  return createHash('sha256').update([model, effort, input].join('\n')).digest('hex')
}

/** The stored reply for this owner and key, with the time it was stored (the time of the original call). Undefined on a miss. */
export async function findCached(
  db: Database,
  ownerId: number,
  key: string,
): Promise<{ response: string; createdAt: Date } | undefined> {
  const [row] = await db
    .select({ response: modelCache.response, createdAt: modelCache.createdAt })
    .from(modelCache)
    .where(and(eq(modelCache.ownerId, ownerId), eq(modelCache.key, key)))
  return row
}

/**
 * Stores a reply under this owner's key. A row already there (a bypass re-run, or a racing first call) is
 * replaced in place, with the new response and time, so the key keeps one row. The stage is set only on insert:
 * the key does not include the stage, so the label stays with the call that first stored the reply.
 */
export async function storeCached(
  db: Database,
  ownerId: number,
  stage: string,
  key: string,
  response: string,
  calledAt: Date,
): Promise<void> {
  await db
    .insert(modelCache)
    .values({ ownerId, stage, key, response, createdAt: calledAt })
    .onConflictDoUpdate({
      target: [modelCache.ownerId, modelCache.key],
      set: { response, createdAt: calledAt },
    })
}
