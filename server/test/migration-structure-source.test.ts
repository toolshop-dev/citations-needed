import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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

describe('structure source: migration 0014 on a database at 0013', () => {
  it('keeps every existing argument and claim, and leaves argument.structure_source_json null for them', { timeout: 60_000 }, async () => {
    // A copy of the migrations without 0014, so the database is at the state before this change.
    scratch = mkdtempSync(path.join(tmpdir(), 'cn-structure-source-'))
    cpSync(drizzleDir, scratch, { recursive: true })
    const journalPath = path.join(scratch, 'meta/_journal.json')
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: Array<{ tag: string }> }
    journal.entries = journal.entries.filter((e) => !e.tag.startsWith('0014_'))
    writeFileSync(journalPath, JSON.stringify(journal))

    client = new PGlite()
    await migrate(drizzle(client, { schema }), { migrationsFolder: scratch })
    await client.query(`insert into users (workos_user_id) values ('wos_alice')`)
    await client.query(`insert into argument (owner_id, title, text) values (1, 'Coffee', 'Coffee helps.')`)
    await client.query(`insert into claim (owner_id, argument_id, text) values (1, 1, 'Coffee improves focus.')`)
    const before = await client.query(`select id, title, text from argument order by id`)

    // Now the real migrations, as the server runs them at start-up.
    await migrate(drizzle(client, { schema }), { migrationsFolder: drizzleDir })

    const arguments_ = await client.query(`select id, title, text from argument order by id`)
    expect(arguments_.rows).toEqual(before.rows)
    const claims = await client.query(`select count(*)::int as n from claim`)
    expect(claims.rows).toEqual([{ n: 1 }])

    const columns = await client.query<{ data_type: string }>(
      `select data_type from information_schema.columns where table_schema = 'public' and table_name = 'argument' and column_name = 'structure_source_json'`,
    )
    expect(columns.rows).toEqual([{ data_type: 'jsonb' }])

    const sources = await client.query(`select structure_source_json from argument`)
    expect(sources.rows).toEqual([{ structure_source_json: null }])
  })
})
