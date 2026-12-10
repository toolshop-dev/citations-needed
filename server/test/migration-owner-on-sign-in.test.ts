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

describe('migration 0011: owner on first sign-in', () => {
  it('keeps linked owners and drops external_key', { timeout: 30_000 }, async () => {
    // Migrate only up to 0010, the state a deployed server has before this change.
    const scratch = mkdtempSync(path.join(tmpdir(), 'cn-mig-'))
    cpSync(drizzleDir, scratch, { recursive: true })
    const journalPath = path.join(scratch, 'meta/_journal.json')
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: Array<{ tag: string }> }
    journal.entries = journal.entries.filter((e) => !e.tag.startsWith('0011_'))
    writeFileSync(journalPath, JSON.stringify(journal))

    client = new PGlite()
    await migrate(drizzle(client, { schema }), { migrationsFolder: scratch })
    await client.query(`insert into users (external_key, workos_user_id) values ('staging-1', 'wos_one')`)

    const migration = readFileSync(path.join(drizzleDir, '0011_owner_on_sign_in.sql'), 'utf8')
    for (const statement of migration.split('--> statement-breakpoint')) {
      if (statement.trim()) await client.exec(statement)
    }

    const { rows } = await client.query<{ workos_user_id: string }>(`select workos_user_id from users`)
    expect(rows).toEqual([{ workos_user_id: 'wos_one' }])
    const { rows: columns } = await client.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = 'users'`,
    )
    expect(columns.map((c) => c.column_name)).not.toContain('external_key')
  })

  it('refuses to run while an owner has no WorkOS user, so no row is lost silently', { timeout: 30_000 }, async () => {
    const scratch = mkdtempSync(path.join(tmpdir(), 'cn-mig-'))
    cpSync(drizzleDir, scratch, { recursive: true })
    const journalPath = path.join(scratch, 'meta/_journal.json')
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: Array<{ tag: string }> }
    journal.entries = journal.entries.filter((e) => !e.tag.startsWith('0011_'))
    writeFileSync(journalPath, JSON.stringify(journal))

    client = new PGlite()
    await migrate(drizzle(client, { schema }), { migrationsFolder: scratch })
    await client.query(`insert into users (external_key) values ('staging-1')`)

    const migration = readFileSync(path.join(drizzleDir, '0011_owner_on_sign_in.sql'), 'utf8')
    const [first] = migration.split('--> statement-breakpoint')
    await expect(client.exec(first)).rejects.toThrow()
  })
})
