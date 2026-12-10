import { and, eq, isNull } from 'drizzle-orm'
import type { Database } from '../db/client.ts'
import { users } from '../db/schema.ts'
import type { SessionUser } from '../session.ts'

/** The signed-in WorkOS account cannot be linked to an owner row. The gate answers 403 for it, not a sign-in redirect. */
export class AccountError extends Error {}

/** Inserts an owner row with the given email (lower-cased) and returns its id. Tests and the sign-in path use it. */
export async function createUser(db: Database, email: string, workosUserId?: string): Promise<number> {
  const [row] = await db
    .insert(users)
    .values({ username: email.trim().toLowerCase(), workosUserId: workosUserId ?? null })
    .returning({ id: users.id })
  return row.id
}

/**
 * The owner row for a signed-in WorkOS user. Matched by WorkOS user ID first. An account the owner
 * created by hand has no WorkOS ID yet, so it is matched by email, and the ID is saved on that first
 * sign-in. An email that already belongs to a different WorkOS user is refused. With no match, a row
 * is created.
 */
export async function ownerForUser(db: Database, user: SessionUser): Promise<number> {
  const [byId] = await db.select({ id: users.id }).from(users).where(eq(users.workosUserId, user.workosUserId))
  if (byId) return byId.id

  // An unverified email could belong to someone else, so it may not claim or create an owner row.
  if (!user.emailVerified) throw new AccountError('email is not verified')

  const [byEmail] = await db
    .select({ id: users.id, workosUserId: users.workosUserId })
    .from(users)
    .where(eq(users.username, user.email))
  if (byEmail) {
    if (byEmail.workosUserId !== null) throw new AccountError('email is already linked to another WorkOS user')
    // The IS NULL guard keeps a concurrent first sign-in from overwriting the link.
    const linked = await db
      .update(users)
      .set({ workosUserId: user.workosUserId })
      .where(and(eq(users.id, byEmail.id), isNull(users.workosUserId)))
      .returning({ id: users.id })
    if (linked.length === 0) throw new AccountError('owner row was linked by another sign-in')
    return byEmail.id
  }

  await db
    .insert(users)
    .values({ username: user.email, workosUserId: user.workosUserId })
    .onConflictDoNothing({ target: users.username })
  const [created] = await db.select({ id: users.id }).from(users).where(eq(users.workosUserId, user.workosUserId))
  if (!created) throw new Error('could not create the owner row')
  return created.id
}
