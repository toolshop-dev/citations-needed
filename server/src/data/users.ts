import { and, eq, isNull } from 'drizzle-orm'
import type { Database } from '../db/client.ts'
import { users } from '../db/schema.ts'
import type { SessionUser } from '../session.ts'

/** The signed-in account cannot be linked to an owner row. The gate answers 403 for it, not a sign-in redirect. */
export class AccountError extends Error {}

/** Inserts an owner row with the given key and returns its id. Tests and the seed use it. */
export async function createUser(db: Database, externalKey: string, workosUserId?: string): Promise<number> {
  const [row] = await db
    .insert(users)
    .values({ externalKey, workosUserId: workosUserId ?? null })
    .returning({ id: users.id })
  return row.id
}

/**
 * The owner row for a signed-in WorkOS user, by the key WorkOS carries as the user's externalId.
 * The key must name an existing row (the seed creates them). The first sign-in saves the WorkOS
 * user ID on the row. A key already linked to another WorkOS user, or a user with no key, is refused.
 */
export async function ownerForUser(db: Database, user: SessionUser): Promise<number> {
  if (user.externalId === null) throw new AccountError('account has no owner key')

  const [row] = await db
    .select({ id: users.id, workosUserId: users.workosUserId })
    .from(users)
    .where(eq(users.externalKey, user.externalId))
  if (!row) throw new AccountError('owner key is not seeded')

  if (row.workosUserId === user.workosUserId) return row.id
  if (row.workosUserId !== null) throw new AccountError('owner key is already linked to another WorkOS user')

  // The IS NULL guard keeps a concurrent first sign-in from overwriting the link.
  const linked = await db
    .update(users)
    .set({ workosUserId: user.workosUserId })
    .where(and(eq(users.id, row.id), isNull(users.workosUserId)))
    .returning({ id: users.id })
  if (linked.length === 0) throw new AccountError('owner key was linked by another sign-in')
  return row.id
}
