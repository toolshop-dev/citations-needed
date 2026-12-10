import { fileURLToPath } from 'node:url'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { requireEnv } from '../config.ts'
import { createDatabase } from './client.ts'

const { pool, db } = createDatabase(requireEnv(process.env, 'DATABASE_URL'))
try {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../../drizzle', import.meta.url)) })
  console.log('migrations applied')
} finally {
  await pool.end()
}
