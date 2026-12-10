import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { afterEach, describe, expect, it } from 'vitest'
import * as schema from '../src/db/schema.ts'
import type { Database } from '../src/db/client.ts'
import { listClaims } from '../src/data/claim.ts'

const drizzleDir = path.resolve(import.meta.dirname, '../drizzle')
const flattenFile = readdirSync(drizzleDir).find((f) => /^0009_.*\.sql$/.test(f))
let client: PGlite | undefined
let scratch: string | undefined

afterEach(async () => {
  await client?.close()
  if (scratch) rmSync(scratch, { recursive: true, force: true })
  client = undefined
  scratch = undefined
})

describe('flatten the claim hierarchy: migration 0009 on a database with a parent-linked tree', () => {
  it('keeps every claim with its text, drops parent_id, and stores each claim\'s first 8 children as sub_claim_texts', async () => {
    // A copy of the migrations without 0009, so the database is at the state before this change.
    scratch = mkdtempSync(path.join(tmpdir(), 'cn-flat-'))
    cpSync(drizzleDir, scratch, { recursive: true })
    const journalPath = path.join(scratch, 'meta/_journal.json')
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: Array<{ tag: string }> }
    journal.entries = journal.entries.filter((e) => !e.tag.startsWith('0009_'))
    writeFileSync(journalPath, JSON.stringify(journal))

    client = new PGlite()
    await migrate(drizzle(client, { schema }), { migrationsFolder: scratch })
    await client.query(`insert into users (username, password_hash) values ('alice', 'x')`)
    await client.query(`insert into argument (owner_id, title, text) values (1, 'Coffee', 'Coffee helps.')`)
    // Claim 1 is the root with nine children (ids 2 to 10); claim 11 is a child of claim 2; claim 12 stands alone.
    await client.query(`insert into claim (owner_id, argument_id, text) values (1, 1, 'Coffee improves focus.')`)
    for (let i = 1; i <= 9; i++) {
      await client.query(`insert into claim (owner_id, argument_id, parent_id, text) values (1, 1, 1, $1)`, [`Sub ${i}.`])
    }
    await client.query(`insert into claim (owner_id, argument_id, parent_id, text) values (1, 1, 2, 'Grandchild.')`)
    await client.query(`insert into claim (owner_id, argument_id, text) values (1, 1, 'Tea is calming.')`)
    const before = await client.query<{ id: number; text: string }>(`select id, text from claim order by id`)

    // Run the statements of 0009 one at a time, as drizzle does, and check the result.
    const migration = readFileSync(path.join(drizzleDir, flattenFile!), 'utf8')
    for (const statement of migration.split('--> statement-breakpoint')) {
      if (statement.trim()) await client.exec(statement)
    }

    const after = await client.query<{ id: number; text: string }>(`select id, text from claim order by id`)
    expect(after.rows).toEqual(before.rows)
    const columns = await client.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'claim'`,
    )
    expect(columns.rows.map((r) => r.column_name)).not.toContain('parent_id')

    const subs = await client.query<{ id: number; sub_claim_texts: string[] }>(
      `select id, sub_claim_texts from claim order by id`,
    )
    const byId = new Map(subs.rows.map((r) => [r.id, r.sub_claim_texts]))
    expect(byId.get(1)).toEqual(['Sub 1.', 'Sub 2.', 'Sub 3.', 'Sub 4.', 'Sub 5.', 'Sub 6.', 'Sub 7.', 'Sub 8.'])
    expect(byId.get(2)).toEqual(['Grandchild.'])
    expect(byId.get(12)).toEqual([])
  }, 60_000)

  it('de-duplicates repeated child texts, and leaves out a claim that names itself as its parent', async () => {
    scratch = mkdtempSync(path.join(tmpdir(), 'cn-flat-'))
    cpSync(drizzleDir, scratch, { recursive: true })
    const journalPath = path.join(scratch, 'meta/_journal.json')
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: Array<{ tag: string }> }
    journal.entries = journal.entries.filter((e) => !e.tag.startsWith('0009_'))
    writeFileSync(journalPath, JSON.stringify(journal))

    client = new PGlite()
    await migrate(drizzle(client, { schema }), { migrationsFolder: scratch })
    await client.query(`insert into users (username, password_hash) values ('alice', 'x')`)
    await client.query(`insert into argument (owner_id, title, text) values (1, 'Coffee', 'Coffee helps.')`)
    // Claim 1 has two children with the same text (ids 2 and 3); claim 4 names itself as its parent.
    await client.query(`insert into claim (owner_id, argument_id, text) values (1, 1, 'Parent.')`)
    await client.query(`insert into claim (owner_id, argument_id, parent_id, text) values (1, 1, 1, 'Same.')`)
    await client.query(`insert into claim (owner_id, argument_id, parent_id, text) values (1, 1, 1, 'Same.')`)
    await client.query(`insert into claim (owner_id, argument_id, parent_id, text) values (1, 1, 4, 'Self.')`)
    await client.query(`update claim set parent_id = 4 where id = 4`)

    const migration = readFileSync(path.join(drizzleDir, flattenFile!), 'utf8')
    for (const statement of migration.split('--> statement-breakpoint')) {
      if (statement.trim()) await client.exec(statement)
    }

    const subs = await client.query<{ id: number; sub_claim_texts: string[] }>(`select id, sub_claim_texts from claim order by id`)
    const byId = new Map(subs.rows.map((r) => [r.id, r.sub_claim_texts]))
    expect(byId.get(1)).toEqual(['Same.'])
    expect(byId.get(4)).toEqual([])
  }, 60_000)

  it('trims child texts, drops empty ones, and groups repeats by the trimmed text', async () => {
    scratch = mkdtempSync(path.join(tmpdir(), 'cn-flat-'))
    cpSync(drizzleDir, scratch, { recursive: true })
    const journalPath = path.join(scratch, 'meta/_journal.json')
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: Array<{ tag: string }> }
    journal.entries = journal.entries.filter((e) => !e.tag.startsWith('0009_'))
    writeFileSync(journalPath, JSON.stringify(journal))

    client = new PGlite()
    await migrate(drizzle(client, { schema }), { migrationsFolder: scratch })
    await client.query(`insert into users (username, password_hash) values ('alice', 'x')`)
    await client.query(`insert into argument (owner_id, title, text) values (1, 'Coffee', 'Coffee helps.')`)
    await client.query(`insert into claim (owner_id, argument_id, text) values (1, 1, 'Parent.')`)
    for (const text of ['', ' Same. ', 'Same.']) {
      await client.query(`insert into claim (owner_id, argument_id, parent_id, text) values (1, 1, 1, $1)`, [text])
    }

    const migration = readFileSync(path.join(drizzleDir, flattenFile!), 'utf8')
    for (const statement of migration.split('--> statement-breakpoint')) {
      if (statement.trim()) await client.exec(statement)
    }

    const { rows } = await client.query<{ sub_claim_texts: string[] }>(`select sub_claim_texts from claim where id = 1`)
    expect(rows[0].sub_claim_texts).toEqual(['Same.'])
  }, 60_000)

  it('after 0009, the argument lists each claim once and with no parent field', async () => {
    scratch = mkdtempSync(path.join(tmpdir(), 'cn-flat-'))
    cpSync(drizzleDir, scratch, { recursive: true })
    const journalPath = path.join(scratch, 'meta/_journal.json')
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: Array<{ tag: string }> }
    journal.entries = journal.entries.filter((e) => !e.tag.startsWith('0009_'))
    writeFileSync(journalPath, JSON.stringify(journal))

    client = new PGlite()
    const db = drizzle(client, { schema })
    await migrate(db, { migrationsFolder: scratch })
    await client.query(`insert into users (username, password_hash) values ('alice', 'x')`)
    await client.query(`insert into argument (owner_id, title, text) values (1, 'Coffee', 'Coffee helps.')`)
    await client.query(`insert into claim (owner_id, argument_id, text) values (1, 1, 'Coffee improves focus.')`)
    await client.query(`insert into claim (owner_id, argument_id, parent_id, text) values (1, 1, 1, 'Caffeine blocks adenosine.')`)
    await client.query(`insert into claim (owner_id, argument_id, parent_id, text) values (1, 1, 1, 'Caffeine lifts alertness.')`)

    const migration = readFileSync(path.join(drizzleDir, flattenFile!), 'utf8')
    for (const statement of migration.split('--> statement-breakpoint')) {
      if (statement.trim()) await client.exec(statement)
    }

    const listed = await listClaims(db as unknown as Database, 1, 1)
    expect(listed.map((c) => c.id).sort((a, b) => a - b)).toEqual([1, 2, 3])
    for (const c of listed) expect(c, 'no parent field after the migration').not.toHaveProperty('parentId')
  }, 60_000)
})
