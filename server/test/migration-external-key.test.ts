import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { afterEach, describe, expect, it } from 'vitest'
import * as schema from '../src/db/schema.ts'

const drizzleDir = path.resolve(import.meta.dirname, '../drizzle')
let client: PGlite | undefined

afterEach(async () => {
  await client?.close()
  client = undefined
})

describe('migration 0010: owner keys', () => {
  it('copies each existing username into external_key, and drops username', { timeout: 30_000 }, async () => {
    // Migrate only up to 0009, so the database is at the state a deployed server has before this change.
    const scratch = mkdtempSync(path.join(tmpdir(), 'cn-mig-'))
    cpSync(drizzleDir, scratch, { recursive: true })
    const journalPath = path.join(scratch, 'meta/_journal.json')
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: Array<{ tag: string }> }
    journal.entries = journal.entries.filter((e) => !/^001[01]_/.test(e.tag))
    writeFileSync(journalPath, JSON.stringify(journal))

    client = new PGlite()
    const db = drizzle(client, { schema })
    await migrate(db, { migrationsFolder: scratch })
    await client.query(`insert into users (username) values ('user-one'), ('user-two')`)

    const migration = readFileSync(path.join(drizzleDir, '0010_external_owner_key.sql'), 'utf8')
    for (const statement of migration.split('--> statement-breakpoint')) {
      if (statement.trim()) await client.exec(statement)
    }

    const { rows } = await client.query<{ external_key: string }>(`select external_key from users order by id`)
    expect(rows.map((r) => r.external_key)).toEqual(['user-one', 'user-two'])
    const { rows: columns } = await client.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = 'users'`,
    )
    expect(columns.map((c) => c.column_name)).not.toContain('username')
  })
})
