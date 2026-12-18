import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { seedDatabase } from '../src/db/seed.ts'
import { argument, bookmark, claim, users, work, workLink } from '../src/db/schema.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

let ctx: TestDb

beforeEach(async () => {
  ctx = await createTestDb()
  delete process.env.SEED_WORKOS_USER_ID
})

afterEach(async () => {
  delete process.env.SEED_WORKOS_USER_ID
  await ctx.client.close()
})

async function counts() {
  return {
    users: (await ctx.db.select().from(users)).length,
    arguments: (await ctx.db.select().from(argument)).length,
    claims: (await ctx.db.select().from(claim)).length,
    works: (await ctx.db.select().from(work)).length,
    bookmarks: (await ctx.db.select().from(bookmark)).length,
    workLinks: (await ctx.db.select().from(workLink)).length,
  }
}

// Every text value the seed writes, JSON included, so one pattern check covers all of them.
async function seededText(): Promise<string> {
  const rows = [
    ...(await ctx.db.select().from(users)),
    ...(await ctx.db.select().from(argument)),
    ...(await ctx.db.select().from(claim)),
    ...(await ctx.db.select().from(work)),
    ...(await ctx.db.select().from(bookmark)),
    ...(await ctx.db.select().from(workLink)),
  ]
  return JSON.stringify(rows)
}

describe('seedDatabase', () => {
  it('creates 2 arguments, 4 claims, 3 works, 2 bookmarks and their links under the seed owner', async () => {
    await seedDatabase(ctx.db)
    expect(await counts()).toEqual({ users: 1, arguments: 2, claims: 4, works: 3, bookmarks: 2, workLinks: 6 })
    const [owner] = await ctx.db.select().from(users)
    expect(owner.workosUserId).toBe('seed-owner')
    const owned = (await ctx.db.select().from(claim)).every((c) => c.ownerId === owner.id)
    expect(owned).toBe(true)
    // Four claim links and two bookmark links, one per claim or bookmark.
    const links = await ctx.db.select().from(workLink)
    expect(links.filter((l) => l.claimId !== null)).toHaveLength(4)
    expect(links.filter((l) => l.bookmarkId !== null)).toHaveLength(2)
  })

  it('a second seed on a non-empty database throws and changes nothing', async () => {
    await seedDatabase(ctx.db)
    const before = await counts()
    await expect(seedDatabase(ctx.db)).rejects.toThrow(/not empty/)
    expect(await counts()).toEqual(before)
  })

  it('no seeded text looks like an email address, a URL with credentials, or a secret', async () => {
    await seedDatabase(ctx.db)
    const text = await seededText()
    expect(text).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/)
    expect(text).not.toMatch(/:\/\/[^/\s"]*:[^/\s"@]*@/)
    expect(text).not.toMatch(/password|secret|token|api[ _-]?key/i)
  })

  it('owns the seed under SEED_WORKOS_USER_ID when it is set', async () => {
    process.env.SEED_WORKOS_USER_ID = 'user_seed_example'
    await seedDatabase(ctx.db)
    const [owner] = await ctx.db.select().from(users)
    expect(owner.workosUserId).toBe('user_seed_example')
  })

  it('owns the seed under seed-owner when SEED_WORKOS_USER_ID is empty', async () => {
    process.env.SEED_WORKOS_USER_ID = ''
    await seedDatabase(ctx.db)
    const [owner] = await ctx.db.select().from(users)
    expect(owner.workosUserId).toBe('seed-owner')
  })
})
