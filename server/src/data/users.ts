import { eq } from 'drizzle-orm'
import type { Database } from '../db/client.ts'
import { users } from '../db/schema.ts'
import type { SessionUser } from '../session.ts'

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

  const [byEmail] = await db
    .select({ id: users.id, workosUserId: users.workosUserId })
    .from(users)
    .where(eq(users.username, user.email))
  if (byEmail) {
    if (byEmail.workosUserId !== null) throw new Error('email is already linked to another WorkOS user')
    await db.update(users).set({ workosUserId: user.workosUserId }).where(eq(users.id, byEmail.id))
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
