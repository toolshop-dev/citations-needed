import { hash, verify } from '@node-rs/argon2'
import { eq } from 'drizzle-orm'
import type { Database } from '../db/client.ts'
import { users } from '../db/schema.ts'

/** Creates a user with an argon2 password hash and returns the user id. */
export async function createUser(db: Database, username: string, password: string): Promise<number> {
  const passwordHash = await hash(password)
  const [row] = await db.insert(users).values({ username, passwordHash }).returning({ id: users.id })
  return row.id
}

// Standard base64 with padding, as the Rust decoder accepted.
const base64Pattern = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/

/**
 * Makes sure each configured user has a row, with a hash of the configured password. A changed
 * password replaces the hash. Run at startup, so the pipeline routes can find the owner of a request.
 */
export async function ensureUsers(db: Database, configured: Array<{ name: string; password: string }>): Promise<void> {
  for (const { name, password } of configured) {
    const passwordHash = await hash(password)
    await db
      .insert(users)
      .values({ username: name, passwordHash })
      .onConflictDoUpdate({ target: users.username, set: { passwordHash } })
  }
}

/**
 * Parses an `Authorization: Basic ...` header and returns the user id when the credentials match.
 * A malformed header, unknown user, wrong password or database error returns undefined.
 */
export async function basicAuth(db: Database, header: string | undefined): Promise<number | undefined> {
  const [scheme = '', encoded = ''] = (header ?? '').trim().split(/ (.*)/s)
  if (scheme.toLowerCase() !== 'basic' || !base64Pattern.test(encoded.trim())) return undefined

  let credentials: string
  try {
    const bytes = Buffer.from(encoded.trim(), 'base64')
    credentials = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return undefined
  }
  const colon = credentials.indexOf(':')
  if (colon < 0) return undefined
  const username = credentials.slice(0, colon)
  const password = credentials.slice(colon + 1)

  try {
    const [user] = await db
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.username, username))
    if (!user) return undefined
    return (await verify(user.passwordHash, password)) ? user.id : undefined
  } catch {
    return undefined
  }
}
