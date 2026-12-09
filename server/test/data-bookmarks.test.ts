import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { users } from '../src/db/schema.ts'
import { createArgument } from '../src/data/argument.ts'
import { createBookmark, getBookmark } from '../src/data/bookmark.ts'
import { createClaim, deleteClaim, updateClaimText } from '../src/data/claim.ts'
import { createRun, deleteRun } from '../src/data/run.ts'
import { upsertWork } from '../src/data/work.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

let ctx: TestDb

beforeEach(async () => {
  ctx = await createTestDb()
})

afterEach(async () => {
  await ctx.client.close()
})

describe('bookmarks', () => {
  it('keep their original text after the argument is restructured', async () => {
    const [row] = await ctx.db
      .insert(users)
      .values({ username: 'alice', passwordHash: 'not-used' })
      .returning({ id: users.id })
    const alice = row.id

    const arg = await createArgument(ctx.db, alice, 'Coffee', 'Coffee is healthy.')
    const claim = await createClaim(ctx.db, alice, arg, 'Coffee is healthy.')
    const queries = ['coffee health outcomes', 'caffeine cohort']
    const run = await createRun(ctx.db, alice, claim, queries)
    const work = await upsertWork(ctx.db, alice, 'W1', '10.1000/x', 'A cohort study')
    const bookmark = await createBookmark(ctx.db, alice, run, work, {
      claim: 'Coffee is healthy.',
      queries,
    })

    await updateClaimText(ctx.db, alice, claim, 'Coffee is harmful.')
    await deleteRun(ctx.db, alice, run)
    await deleteClaim(ctx.db, alice, claim)

    const kept = await getBookmark(ctx.db, alice, bookmark)
    expect(kept, 'bookmark must survive the restructure').toBeDefined()
    expect(kept?.runId).toBeNull()
    expect(kept?.snapshot).toEqual({ claim: 'Coffee is healthy.', queries })
  })
})
