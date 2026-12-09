import { fileURLToPath } from 'node:url'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { loadUsers, requireEnv } from '../config.ts'
import { ensureUsers } from '../data/users.ts'
import { createDatabase } from './client.ts'

const { pool, db } = createDatabase(requireEnv(process.env, 'DATABASE_URL'))
try {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../../drizzle', import.meta.url)) })
  // Users come from AUTH_*, so the pipeline routes can find the owner of a request. A failure here fails the migrate step.
  await ensureUsers(db, loadUsers(process.env))
  console.log('migrations applied, users synced')
} finally {
  await pool.end()
}
