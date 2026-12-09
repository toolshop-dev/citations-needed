import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import * as schema from '../../src/db/schema.ts'

export type TestDb = { client: PGlite; db: PgliteDatabase<typeof schema> }

const migrationsFolder = path.resolve(import.meta.dirname, '../../drizzle')

export async function createTestDb(): Promise<TestDb> {
  const client = new PGlite()
  const db = drizzle(client, { schema })
  await migrateTestDb(db)
  return { client, db }
}

export function migrateTestDb(db: PgliteDatabase<typeof schema>): Promise<void> {
  return migrate(db, { migrationsFolder })
}
