import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { argument, bookmark, claim, users, work } from '../src/db/schema.ts'
import { createTestDb, migrateTestDb, type TestDb } from './support/pglite.ts'

let ctx: TestDb

beforeEach(async () => {
  ctx = await createTestDb()
})

afterEach(async () => {
  await ctx.client.close()
})

async function tableNames(): Promise<string[]> {
  const { rows } = await ctx.client.query<{ table_name: string }>(
    `select table_name from information_schema.tables
     where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`,
  )
  return rows.map((r) => r.table_name)
}

async function columnNames(table: string): Promise<string[]> {
  const { rows } = await ctx.client.query<{ column_name: string }>(
    `select column_name from information_schema.columns
     where table_schema = 'public' and table_name = $1 order by ordinal_position`,
    [table],
  )
  return rows.map((r) => r.column_name)
}

describe('data model migrations', () => {
  it('migrations apply to an empty database and create the seven data tables', async () => {
    const names = await tableNames()
    for (const table of ['users', 'argument', 'claim', 'run', 'run_candidate', 'work', 'bookmark']) {
      expect(names, `missing table ${table}`).toContain(table)
    }
  })

  it('run keeps its fallback searches, and run_candidate has owner, run, work, selection, reason and snapshot', async () => {
    expect(await columnNames('run')).toContain('fallback_json')
    expect(await columnNames('run_candidate')).toEqual([
      'id', 'owner_id', 'run_id', 'candidate_key', 'work_id', 'selected', 'reason', 'snapshot_json', 'created_at',
    ])
  })

  it('drops the stub arguments table', async () => {
    expect(await tableNames()).not.toContain('arguments')
  })

  it('running migrations a second time records and changes nothing', async () => {
    const migrationRows = () =>
      ctx.client
        .query('select id, hash from drizzle.__drizzle_migrations order by id')
        .then((r) => r.rows)
    const before = await migrationRows()
    const tablesBefore = await tableNames()

    await migrateTestDb(ctx.db)

    expect(await migrationRows()).toEqual(before)
    expect(await tableNames()).toEqual(tablesBefore)
  })

  it('claim has text and no run_id, and run.claim_id references claim(id)', async () => {
    const claimColumns = await columnNames('claim')
    expect(claimColumns, 'claim needs text').toContain('text')
    expect(claimColumns, 'claim must not have run_id').not.toContain('run_id')
    expect(claimColumns, 'claim keeps its sub-claim texts').toContain('sub_claim_texts')
    expect(claimColumns, 'claim has no parent link after the flatten').not.toContain('parent_id')

    const { rows } = await ctx.client.query<{ table_name: string; column_name: string }>(
      `select ccu.table_name, kcu.column_name
       from information_schema.table_constraints tc
       join information_schema.key_column_usage kcu
         on tc.constraint_name = kcu.constraint_name and tc.table_schema = kcu.table_schema
       join information_schema.constraint_column_usage ccu
         on ccu.constraint_name = tc.constraint_name
       where tc.constraint_type = 'FOREIGN KEY' and tc.table_name = 'run'`,
    )
    expect(rows).toContainEqual({ table_name: 'claim', column_name: 'claim_id' })
  })

  it('argument, claim, run, work and bookmark each have owner_id referencing users(id)', async () => {
    for (const table of ['argument', 'claim', 'run', 'work', 'bookmark']) {
      expect(await columnNames(table), table).toContain('owner_id')
      const { rows } = await ctx.client.query(
        `select 1 from information_schema.key_column_usage kcu
         join information_schema.constraint_column_usage ccu
           on ccu.constraint_name = kcu.constraint_name
         where kcu.table_name = $1 and kcu.column_name = 'owner_id' and ccu.table_name = 'users'`,
        [table],
      )
      expect(rows.length, `${table}.owner_id must reference users`).toBe(1)
    }
  })

  it('work rejects a repeated (owner, openalex id) and a repeated (owner, doi), but allows two NULL dois', async () => {
    const [owner] = await ctx.db
      .insert(users)
      .values({ username: 'alice', passwordHash: 'not-used' })
      .returning({ id: users.id })
    const ownerId = owner.id

    await ctx.db
      .insert(work)
      .values({ ownerId, openalexId: 'W1', doi: '10.1/a', title: 'A study' })
    await expect(
      ctx.db.insert(work).values({ ownerId, openalexId: 'W1', doi: '10.1/b', title: 'Same id' }),
    ).rejects.toThrow()
    await expect(
      ctx.db.insert(work).values({ ownerId, openalexId: 'W2', doi: '10.1/a', title: 'Same doi' }),
    ).rejects.toThrow()

    await ctx.db.insert(work).values({ ownerId, openalexId: 'W3', doi: null, title: 'No doi 1' })
    await ctx.db.insert(work).values({ ownerId, openalexId: 'W4', doi: null, title: 'No doi 2' })

    const { rows } = await ctx.client.query('select id from work where owner_id = $1', [ownerId])
    expect(rows).toHaveLength(3)
  })

  it('work_link refuses a row with both a claim and a bookmark, or with neither', async () => {
    const [owner] = await ctx.db.insert(users).values({ username: 'alice', passwordHash: 'not-used' }).returning({ id: users.id })
    const ownerId = owner.id
    const [arg] = await ctx.db.insert(argument).values({ ownerId, title: 'Coffee', text: 'Coffee helps.' }).returning({ id: argument.id })
    const [cl] = await ctx.db.insert(claim).values({ ownerId, argumentId: arg.id, text: 'Coffee helps.' }).returning({ id: claim.id })
    const [w] = await ctx.db.insert(work).values({ ownerId, openalexId: 'W1', doi: null, title: 'A study' }).returning({ id: work.id })
    const [bm] = await ctx.db
      .insert(bookmark)
      .values({ ownerId, workId: w.id, snapshotJson: {} })
      .returning({ id: bookmark.id })

    await ctx.client.query('insert into work_link (owner_id, work_id, claim_id) values ($1, $2, $3)', [ownerId, w.id, cl.id])
    await expect(
      ctx.client.query('insert into work_link (owner_id, work_id, claim_id, bookmark_id) values ($1, $2, $3, $4)', [ownerId, w.id, cl.id, bm.id]),
    ).rejects.toThrow()
    await expect(
      ctx.client.query('insert into work_link (owner_id, work_id) values ($1, $2)', [ownerId, w.id]),
    ).rejects.toThrow()
  })
})
