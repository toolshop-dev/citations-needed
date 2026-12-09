import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'

export function createDatabase(databaseUrl: string) {
  const pool = new Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 3000 })
  // An idle client can fail when Postgres drops it; without a listener Node exits.
  // Log only the message: the error can carry connection details.
  pool.on('error', (error) => {
    console.error(`Postgres connection error: ${error.message}`)
  })
  return { pool, db: drizzle(pool) }
}
