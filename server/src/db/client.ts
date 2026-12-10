import type { SQL } from 'drizzle-orm'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import { errorFields, logger } from '../log.ts'
import * as schema from './schema.ts'

// Any Drizzle Postgres database (node-postgres in the app, PGlite in tests) with this schema.
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>

/** Runs a raw statement and returns its rows (used for INSERT ... SELECT ... RETURNING). */
export async function queryRows<T>(db: Database, query: SQL): Promise<T[]> {
  const result = await db.execute(query)
  return (result as unknown as { rows: T[] }).rows
}

export function createDatabase(databaseUrl: string) {
  const pool = new Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 3000 })
  // An idle client can fail when Postgres drops it; without a listener Node exits.
  // The line carries the error's name and code only: its message can carry connection details.
  pool.on('error', (error) => {
    logger.error('Postgres connection error', { service: 'postgres', ...errorFields(error) })
  })
  return { pool, db: drizzle(pool, { schema }) }
}
