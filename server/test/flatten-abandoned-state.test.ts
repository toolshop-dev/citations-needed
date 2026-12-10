import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { afterEach, describe, expect, it } from 'vitest'
import * as schema from '../src/db/schema.ts'

// The state a database is left in by the first version of the flatten migration (edd755f): it ran that version of
// 0009 already, so sub_claim_texts exists and parent_id is gone. The current migrations must run on top of it.
const drizzleDir = path.resolve(import.meta.dirname, '../drizzle')
const abandonedDir = path.resolve(import.meta.dirname, 'fixtures/abandoned-0009')
let client: PGlite | undefined
let scratch: string | undefined

afterEach(async () => {
  await client?.close()
  if (scratch) rmSync(scratch, { recursive: true, force: true })
  client = undefined
  scratch = undefined
})

describe('the flatten migration on the state an earlier version left', () => {
  it('runs the current migrations without error, keeps every claim, fills sub_claim_texts, and drops parent_id', { timeout: 60_000 }, async () => {
    // Old state: the journal as it was in edd755f, with that version of 0009 and no later migration.
    scratch = mkdtempSync(path.join(tmpdir(), 'cn-abandoned-'))
    cpSync(drizzleDir, scratch, { recursive: true })
    cpSync(path.join(abandonedDir, '0009_flatten_claims.sql'), path.join(scratch, '0009_flatten_claims.sql'))
    cpSync(path.join(abandonedDir, 'meta/_journal.json'), path.join(scratch, 'meta/_journal.json'))
    client = new PGlite()
    const db = drizzle(client, { schema })
    await migrate(db, { migrationsFolder: scratch })
    await client.query(`insert into users (username, password_hash) values ('alice', 'x')`)
    await client.query(`insert into argument (owner_id, title, text) values (1, 'Coffee', 'Coffee helps.')`)
    // That version of 0009 already dropped parent_id and filled sub_claim_texts, so the tree is stored that way.
    await client.query(
      `insert into claim (owner_id, argument_id, text, sub_claim_texts) values (1, 1, 'Coffee improves focus.', '{"Caffeine blocks adenosine.","Caffeine lifts alertness."}')`,
    )
    await client.query(`insert into claim (owner_id, argument_id, text) values (1, 1, 'Caffeine blocks adenosine.'), (1, 1, 'Caffeine lifts alertness.')`)

    // The migrations up to 0010, then the owner gets a WorkOS id (0011 needs one on every user), then the rest.
    const upTo0010 = mkdtempSync(path.join(tmpdir(), 'cn-abandoned-'))
    cpSync(drizzleDir, upTo0010, { recursive: true })
    const journal = JSON.parse(readFileSync(path.join(drizzleDir, 'meta/_journal.json'), 'utf8')) as { entries: Array<{ tag: string }> }
    journal.entries = journal.entries.filter((e) => !/^001[1-2]_/.test(e.tag))
    writeFileSync(path.join(upTo0010, 'meta/_journal.json'), JSON.stringify(journal))
    await migrate(db, { migrationsFolder: upTo0010 })
    rmSync(upTo0010, { recursive: true, force: true })
    await client.query(`update users set workos_user_id = 'wos_alice'`)

    // The current migrations, on top of that state.
    await migrate(db, { migrationsFolder: drizzleDir })

    const { rows } = await client.query<{ id: number; text: string; sub_claim_texts: string[] }>(
      `select id, text, sub_claim_texts from claim order by id`,
    )
    expect(rows.map((r) => r.text)).toEqual(['Coffee improves focus.', 'Caffeine blocks adenosine.', 'Caffeine lifts alertness.'])
    expect(rows[0].sub_claim_texts).toEqual(['Caffeine blocks adenosine.', 'Caffeine lifts alertness.'])
    const columns = await client.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'claim'`,
    )
    expect(columns.rows.map((r) => r.column_name)).not.toContain('parent_id')
  })
})

