import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { afterEach, describe, expect, it } from 'vitest'
import * as schema from '../src/db/schema.ts'

const fullFolder = path.resolve(import.meta.dirname, '../drizzle')
const openClients: PGlite[] = []
const tempFolders: string[] = []

afterEach(async () => {
  for (const client of openClients.splice(0)) await client.close()
  for (const dir of tempFolders.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function openDb() {
  const client = new PGlite()
  openClients.push(client)
  return { client, db: drizzle(client, { schema }) }
}

// A copy of the migrations folder whose journal stops after the given number of entries: the state a
// database is left in by the migrations before the ones under test.
function folderWithEntries(count: number): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'cn-migrate-'))
  tempFolders.push(dir)
  cpSync(fullFolder, dir, { recursive: true })
  const journalPath = path.join(dir, 'meta/_journal.json')
  const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: unknown[] }
  journal.entries = journal.entries.slice(0, count)
  writeFileSync(journalPath, JSON.stringify(journal, null, 2))
  return dir
}

describe('migration 0003: work_link', () => {
  it('creates the work_link table when the migrations run on an empty database', { timeout: 30_000 }, async () => {
    const { client, db } = openDb()
    await migrate(db, { migrationsFolder: fullFolder })

    const { rows } = await client.query(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'work_link' order by ordinal_position`,
    )
    expect(rows.map((r) => (r as { column_name: string }).column_name)).toEqual([
      'id', 'owner_id', 'work_id', 'claim_id', 'bookmark_id', 'created_at',
    ])
  })

  it('from the state left by 0000 to 0005 keeps every row and backfills claim and bookmark links', { timeout: 30_000 }, async () => {
    const { client, db } = openDb()
    await migrate(db, { migrationsFolder: folderWithEntries(6) })

    await client.query(`insert into users (username, password_hash) values ('alice', 'not-used')`)
    await client.query(`insert into argument (owner_id, title, text) values (1, 'Coffee', 'Coffee helps.')`)
    await client.query(
      `insert into claim (owner_id, argument_id, text) values (1, 1, 'Coffee improves focus.'), (1, 1, 'Caffeine aids attention.')`,
    )
    await client.query(
      `insert into run (owner_id, claim_id, queries_json) values (1, 1, '["q"]'), (1, 2, '["q2"]')`,
    )
    await client.query(
      `insert into work (owner_id, openalex_id, doi, title) values (1, 'W1', '10.1/a', 'A study'), (1, 'W2', null, 'Another study')`,
    )
    await client.query(
      `insert into run_candidate (owner_id, run_id, candidate_key, work_id, snapshot_json)
       values (1, 1, 'k1', 1, '{}'), (1, 1, 'k2', 2, '{}'), (1, 2, 'k1', 1, '{}')`,
    )
    await client.query(`insert into bookmark (owner_id, run_id, work_id, snapshot_json) values (1, 1, 2, '{}')`)

    // Through 0010, then link the owner: 0011 refuses an owner with no WorkOS user, so the rest of the chain needs one.
    await migrate(db, { migrationsFolder: folderWithEntries(11) })
    await client.query(`update users set workos_user_id = 'wos_alice'`)
    await migrate(db, { migrationsFolder: fullFolder })

    const count = async (table: string) =>
      Number((await client.query<{ n: number }>(`select count(*)::int as n from ${table}`)).rows[0].n)
    expect({
      users: await count('users'),
      argument: await count('argument'),
      claim: await count('claim'),
      run: await count('run'),
      work: await count('work'),
      run_candidate: await count('run_candidate'),
      bookmark: await count('bookmark'),
    }).toEqual({ users: 1, argument: 1, claim: 2, run: 2, work: 2, run_candidate: 3, bookmark: 1 })

    const claimLinks = await client.query(
      'select claim_id, work_id from work_link where claim_id is not null order by claim_id, work_id',
    )
    expect(claimLinks.rows).toEqual([
      { claim_id: 1, work_id: 1 },
      { claim_id: 1, work_id: 2 },
      { claim_id: 2, work_id: 1 },
    ])
    const bookmarkLinks = await client.query(
      'select bookmark_id, work_id from work_link where bookmark_id is not null',
    )
    expect(bookmarkLinks.rows).toEqual([{ bookmark_id: 1, work_id: 2 }])
  })
})
