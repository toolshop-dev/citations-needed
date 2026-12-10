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

describe('model cache: migration 0013 on a database at 0012', () => {
  it('keeps every existing row, adds model_cache, and leaves run.stage_sources_json null for the old runs', { timeout: 60_000 }, async () => {
    // A copy of the migrations without 0013 and 0014, so the database is at the state before 0013. The migrator only applies
    // entries newer than the last applied one, so 0014 must not be in the copy either.
    scratch = mkdtempSync(path.join(tmpdir(), 'cn-cache-'))
    cpSync(drizzleDir, scratch, { recursive: true })
    const journalPath = path.join(scratch, 'meta/_journal.json')
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: Array<{ tag: string }> }
    journal.entries = journal.entries.filter((e) => !e.tag.startsWith('0013_') && !e.tag.startsWith('0014_'))
    writeFileSync(journalPath, JSON.stringify(journal))

    client = new PGlite()
    await migrate(drizzle(client, { schema }), { migrationsFolder: scratch })
    await client.query(`insert into users (workos_user_id) values ('wos_alice')`)
    await client.query(`insert into argument (owner_id, title, text) values (1, 'Coffee', 'Coffee helps.')`)
    await client.query(`insert into claim (owner_id, argument_id, text) values (1, 1, 'Coffee improves focus.')`)
    await client.query(`insert into run (owner_id, claim_id, queries_json) values (1, 1, '["coffee focus"]')`)
    await client.query(`insert into work (owner_id, openalex_id, title) values (1, 'W1', 'A work')`)
    await client.query(`insert into bookmark (owner_id, run_id, work_id, snapshot_json) values (1, 1, 1, '{}')`)
    const before = await client.query(`select id, text from claim order by id`)

    // Now the real migrations, as the server runs them at start-up.
    await migrate(drizzle(client, { schema }), { migrationsFolder: drizzleDir })

    const claims = await client.query(`select id, text from claim order by id`)
    expect(claims.rows).toEqual(before.rows)
    const bookmarks = await client.query(`select count(*)::int as n from bookmark`)
    expect(bookmarks.rows).toEqual([{ n: 1 }])

    const columns = await client.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'model_cache' order by ordinal_position`,
    )
    expect(columns.rows.map((r) => r.column_name)).toEqual(['id', 'owner_id', 'stage', 'key', 'response', 'created_at'])

    const stages = await client.query(`select stage_sources_json from run`)
    expect(stages.rows).toEqual([{ stage_sources_json: null }])
  })
})
