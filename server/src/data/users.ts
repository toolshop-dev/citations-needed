import { eq } from 'drizzle-orm'
import type { Database } from '../db/client.ts'
import { users } from '../db/schema.ts'
import type { SessionUser } from '../session.ts'

/** Inserts an owner row for a WorkOS user ID and returns its id. Tests use it; sign-in uses ownerForUser. */
export async function createUser(db: Database, workosUserId: string): Promise<number> {
  const [row] = await db.insert(users).values({ workosUserId }).returning({ id: users.id })
  return row.id
}

/**
 * The owner row for a signed-in WorkOS user. The first sign-in creates it, so each WorkOS account owns
 * its own data. Sign-up is off in WorkOS, so only accounts the owner creates reach this.
 */
export async function ownerForUser(db: Database, user: SessionUser): Promise<number> {
  // A concurrent first sign-in may insert the row first; the conflict is ignored and the row is read back.
  await db.insert(users).values({ workosUserId: user.workosUserId }).onConflictDoNothing({ target: users.workosUserId })
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.workosUserId, user.workosUserId))
  return row.id
}
