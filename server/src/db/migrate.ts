import { fileURLToPath } from 'node:url'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { requireEnv } from '../config.ts'
import { createDatabase } from './client.ts'
import { readOwnerKeys, seedOwners } from './seed.ts'

const { pool, db } = createDatabase(requireEnv(process.env, 'DATABASE_URL'))
try {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../../drizzle', import.meta.url)) })
  await seedOwners(db, readOwnerKeys())
  console.log('migrations applied, owners seeded')
} finally {
  await pool.end()
}
