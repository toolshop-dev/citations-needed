import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { users } from '../src/db/schema.ts'
import { createArgument, getArgument, listArguments } from '../src/data/argument.ts'
import { createBookmark, getBookmark, listBookmarks } from '../src/data/bookmark.ts'
import { createClaim } from '../src/data/claim.ts'
import { createRun } from '../src/data/run.ts'
import { NotFoundError } from '../src/data/errors.ts'
import { upsertWork } from '../src/data/work.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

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

describe('owner scoping', () => {
  it('a user sees only their own arguments, in the list and by id', async () => {
    const alice = await addUser('alice')
    const bob = await addUser('bob')

    const id = await createArgument(ctx.db, alice, 'Coffee', 'Coffee is healthy.')

    const aliceList = await listArguments(ctx.db, alice)
    expect(aliceList.map((a) => a.id)).toEqual([id])
    expect(await listArguments(ctx.db, bob)).toEqual([])
    expect(await getArgument(ctx.db, bob, id)).toBeUndefined()
  })

  it('a user sees only their own bookmarks, in the list and by id', async () => {
    const alice = await addUser('alice')
    const bob = await addUser('bob')

    const arg = await createArgument(ctx.db, alice, 'Coffee', 'Coffee is healthy.')
    const claim = await createClaim(ctx.db, alice, arg, 'Coffee is healthy.')
    const run = await createRun(ctx.db, alice, claim, ['coffee health'])
    const work = await upsertWork(ctx.db, alice, 'W1', '10.1/x', 'A study')
    const id = await createBookmark(ctx.db, alice, run, work, {
      claim: 'Coffee is healthy.',
      queries: ['coffee health'],
    })

    expect((await listBookmarks(ctx.db, alice)).map((b) => b.id)).toEqual([id])
    expect(await listBookmarks(ctx.db, bob)).toEqual([])
    expect(await getBookmark(ctx.db, bob, id)).toBeUndefined()
  })

  it('a user cannot link to another owner’s rows', async () => {
    const alice = await addUser('alice')
    const bob = await addUser('bob')

    const argA = await createArgument(ctx.db, alice, 'Coffee', 'Coffee is healthy.')
    const claimA = await createClaim(ctx.db, alice, argA, 'Coffee is healthy.')
    const runA = await createRun(ctx.db, alice, claimA, ['coffee'])
    const workA = await upsertWork(ctx.db, alice, 'W1', null, 'A study')
    const snapshot = { claim: 'x' }

    await expect(createClaim(ctx.db, bob, argA, "bob's claim")).rejects.toBeInstanceOf(NotFoundError)
    await expect(createRun(ctx.db, bob, claimA, ['q'])).rejects.toBeInstanceOf(NotFoundError)
    await expect(createBookmark(ctx.db, bob, runA, workA, snapshot)).rejects.toBeInstanceOf(
      NotFoundError,
    )
    const bobWork = await upsertWork(ctx.db, bob, 'W2', null, "Bob's study")
    await expect(createBookmark(ctx.db, bob, runA, bobWork, snapshot)).rejects.toBeInstanceOf(
      NotFoundError,
    )
  })
})
