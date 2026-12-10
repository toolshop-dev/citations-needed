import { cpSync, mkdtempSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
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
    // Drops 0007 and every later migration, so the database is at the state before span links.
    journal.entries = journal.entries.filter((e) => !/^00(0[7-9]|1[01])_/.test(e.tag))
    writeFileSync(journalPath, JSON.stringify(journal))

    client = new PGlite()
    const db = drizzle(client, { schema })
    await migrate(db, { migrationsFolder: scratch })
    await client.query(`insert into users (username, password_hash) values ('alice', 'not-used')`)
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

describe('criterion A5: migration 0008 merges duplicate spans, then adds the unique index', () => {
  it('migrates a database that has duplicate spans, keeps the lowest id with both links, and refuses a new duplicate', async () => {
    scratch = mkdtempSync(path.join(tmpdir(), 'cn-mig-'))
    cpSync(drizzleDir, scratch, { recursive: true })
    const journalPath = path.join(scratch, 'meta/_journal.json')
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: Array<{ tag: string }> }
    // Stop before 0008. Later migrations change users (0009 drops password_hash, 0010 and 0011 change the owner key), which this test inserts into.
    journal.entries = journal.entries.filter((e) => !['0008_', '0009_', '0010_', '0011_'].some((p) => e.tag.startsWith(p)))
    writeFileSync(journalPath, JSON.stringify(journal))

    client = new PGlite()
    const db = drizzle(client, { schema })
    await migrate(db, { migrationsFolder: scratch })
    await client.query(`insert into users (username, password_hash) values ('alice', 'x')`)
    await client.query(`insert into argument (owner_id, title, text) values (1, 'Coffee', 'Coffee is healthy.')`)
    await client.query(`insert into claim (owner_id, argument_id, text) values (1, 1, 'Coffee is healthy.'), (1, 1, 'Coffee helps.')`)
    await client.query(`insert into work (owner_id, openalex_id, title) values (1, 'W1', 'A study')`)
    await client.query(`insert into run (owner_id, claim_id, queries_json) values (1, 1, '[]')`)
    await client.query(`insert into bookmark (owner_id, run_id, work_id, snapshot_json) values (1, 1, 1, '{}')`)
    // Spans 1 and 2 cover the same range; span 2 is the duplicate. Span 2 carries a claim link and a bookmark link, and span 1 a claim link already.
    await client.query(`insert into span (owner_id, argument_id, start_offset, end_offset, quote) values (1, 1, 0, 6, 'Coffee'), (1, 1, 0, 6, 'Coffee')`)
    await client.query(`insert into span_link (owner_id, span_id, claim_id) values (1, 1, 1), (1, 2, 1), (1, 2, 2)`)
    await client.query(`insert into span_link (owner_id, span_id, bookmark_id) values (1, 2, 1)`)

    const migrationFile = readdirSync(drizzleDir).find((f) => f.startsWith('0008_') && f.endsWith('.sql'))
    expect(migrationFile).toBeDefined()
    const migration = readFileSync(path.join(drizzleDir, migrationFile!), 'utf8')
    for (const statement of migration.split('--> statement-breakpoint')) {
      if (statement.trim()) await client.exec(statement)
    }

    const spans = await client.query<{ id: number }>(`select id from span order by id`)
    expect(spans.rows).toEqual([{ id: 1 }])
    const links = await client.query<{ claim_id: number | null; bookmark_id: number | null }>(
      `select claim_id, bookmark_id from span_link where span_id = 1 order by claim_id nulls last, bookmark_id nulls last`,
    )
    expect(links.rows).toEqual([
      { claim_id: 1, bookmark_id: null },
      { claim_id: 2, bookmark_id: null },
      { claim_id: null, bookmark_id: 1 },
    ])
    await expect(
      client.query(`insert into span (owner_id, argument_id, start_offset, end_offset, quote) values (1, 1, 0, 6, 'Coffee')`),
    ).rejects.toThrow()
  }, 60_000)
})
