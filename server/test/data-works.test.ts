import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { users } from '../src/db/schema.ts'
import { upsertWork } from '../src/data/work.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'
import { work } from '../src/db/schema.ts'
import { eq } from 'drizzle-orm'

let ctx: TestDb

beforeEach(async () => {
  ctx = await createTestDb()
})

afterEach(async () => {
  await ctx.client.close()
})

async function addUser(username: string): Promise<number> {
  const [row] = await ctx.db
    .insert(users)
    .values({ username, passwordHash: 'not-used' })
    .returning({ id: users.id })
  return row.id
}

async function workRows(ownerId: number): Promise<number> {
  const rows = await ctx.db.select({ id: work.id }).from(work).where(eq(work.ownerId, ownerId))
  return rows.length
}

describe('works', () => {
  it('a work fetched twice is stored once; a second OpenAlex id with the same DOI is the same work', async () => {
    const alice = await addUser('alice')

    const first = await upsertWork(ctx.db, alice, 'W100', '10.1000/abc', 'A study')
    const second = await upsertWork(ctx.db, alice, 'W100', '10.1000/abc', 'A study')
    expect(second).toBe(first)
    expect(await workRows(alice)).toBe(1)

    // A second OpenAlex id with a DOI this owner holds is the same work: it returns the stored id and keeps its title.
    const other = await upsertWork(ctx.db, alice, 'W200', '10.1000/abc', 'Another record')
    expect(other).toBe(first)
    expect(await workRows(alice)).toBe(1)
    const [row] = await ctx.db.select({ title: work.title, openalexId: work.openalexId }).from(work).where(eq(work.id, first))
    expect(row).toEqual({ title: 'A study', openalexId: 'W100' })
  })

  it('F1: a DOI held by another OpenAlex record returns that row and never writes one OpenAlex title onto it', async () => {
    const alice = await addUser('alice')

    // Decision: the DOI-held row Y is the work and is returned; its title is left as stored (row 2 keeps 'Other').
    const early = await upsertWork(ctx.db, alice, 'W1', null, 'Early record')
    const other = await upsertWork(ctx.db, alice, 'W2', '10.1/d', 'Other')
    const again = await upsertWork(ctx.db, alice, 'W1', '10.1/d', 'W1 now has DOI')
    expect(early).toBe(1)
    expect(other).toBe(2)
    expect(again).toBe(2)
    const [row] = await ctx.db.select({ title: work.title, openalexId: work.openalexId }).from(work).where(eq(work.id, other))
    expect(row).toEqual({ title: 'Other', openalexId: 'W2' })
  })

  it('F3: a later fetch with no DOI keeps the stored DOI, so the same DOI still merges into one work', async () => {
    const alice = await addUser('alice')
    const first = await upsertWork(ctx.db, alice, 'W1', '10.1/keep', 't')
    expect(await upsertWork(ctx.db, alice, 'W1', null, 't')).toBe(first)
    const [kept] = await ctx.db.select({ doi: work.doi }).from(work).where(eq(work.id, first))
    expect(kept?.doi).toBe('10.1/keep')
    expect(await upsertWork(ctx.db, alice, 'W9', '10.1/keep', 't')).toBe(first)
    expect(await workRows(alice)).toBe(1)
  })

  it('the same work for two owners is stored once per owner', async () => {
    const alice = await addUser('alice')
    const bob = await addUser('bob')

    const wa = await upsertWork(ctx.db, alice, 'W100', '10.1000/abc', 'A study')
    const wb = await upsertWork(ctx.db, bob, 'W100', '10.1000/abc', 'A study')
    expect(wb).not.toBe(wa)
    expect(await workRows(alice)).toBe(1)
    expect(await workRows(bob)).toBe(1)
  })
})
