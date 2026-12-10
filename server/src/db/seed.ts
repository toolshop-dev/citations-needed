import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { users } from './schema.ts'
import type { Database } from './client.ts'

/** The owner keys in server/seed/owners.json. Each key is one owner row; WorkOS users carry the key as externalId. */
export function readOwnerKeys(path = fileURLToPath(new URL('../../seed/owners.json', import.meta.url))): string[] {
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as { owners?: unknown }
  if (!Array.isArray(parsed.owners) || !parsed.owners.every((key) => typeof key === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(key))) {
    throw new Error('server/seed/owners.json must hold {"owners": [lower-case keys]}')
  }
  return parsed.owners
}

/** Inserts a row for each key that has none. Running it again changes nothing. */
export async function seedOwners(db: Database, keys: string[]): Promise<void> {
  for (const externalKey of keys) {
    await db.insert(users).values({ externalKey }).onConflictDoNothing({ target: users.externalKey })
  }
}
