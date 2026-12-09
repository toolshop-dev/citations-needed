import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { afterEach, describe, expect, it } from 'vitest'
import * as schema from '../src/db/schema.ts'

const drizzleDir = path.resolve(import.meta.dirname, '../drizzle')
let client: PGlite | undefined
let scratch: string | undefined

afterEach(async () => {
  await client?.close()
  if (scratch) rmSync(scratch, { recursive: true, force: true })
  client = undefined
  scratch = undefined
})

describe('criterion 10: migration 0007 on a database with existing rows', () => {
  it('adds span and span_link and keeps existing arguments and claims unchanged', async () => {
    // A copy of the migrations without 0007, so the database is at the state before this change.
    scratch = mkdtempSync(path.join(tmpdir(), 'cn-mig-'))
    cpSync(drizzleDir, scratch, { recursive: true })
    const journalPath = path.join(scratch, 'meta/_journal.json')
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: Array<{ tag: string }> }
    journal.entries = journal.entries.filter((e) => e.tag !== '0007_span_links')
    writeFileSync(journalPath, JSON.stringify(journal))

    client = new PGlite()
    const db = drizzle(client, { schema })
    await migrate(db, { migrationsFolder: scratch })
    await client.query(`insert into users (username, password_hash) values ('alice', 'x')`)
    await client.query(`insert into argument (owner_id, title, text) values (1, 'Coffee', 'Coffee is healthy.')`)
    await client.query(`insert into claim (owner_id, argument_id, text) values (1, 1, 'Coffee is healthy.')`)

    const migration = readFileSync(path.join(drizzleDir, '0007_span_links.sql'), 'utf8')
    for (const statement of migration.split('--> statement-breakpoint')) {
      if (statement.trim()) await client.exec(statement)
    }

    const tables = await client.query<{ table_name: string }>(
      `select table_name from information_schema.tables where table_schema = 'public' and table_name in ('span', 'span_link')`,
    )
    expect(tables.rows.map((r) => r.table_name).sort()).toEqual(['span', 'span_link'])
    const kept = await client.query<{ text: string }>(`select text from argument`)
    expect(kept.rows).toEqual([{ text: 'Coffee is healthy.' }])
    const claims = await client.query<{ text: string }>(`select text from claim`)
    expect(claims.rows).toEqual([{ text: 'Coffee is healthy.' }])
    await client.query(`insert into span (owner_id, argument_id, start_offset, end_offset, quote) values (1, 1, 0, 6, 'Coffee')`)
    const spans = await client.query<{ n: number }>(`select count(*)::int as n from span`)
    expect(spans.rows[0].n).toBe(1)
  }, 60_000)
})
