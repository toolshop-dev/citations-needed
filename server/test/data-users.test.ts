import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AccountError, createUser, ownerForUser } from '../src/data/users.ts'
import { seedOwners } from '../src/db/seed.ts'
import { users } from '../src/db/schema.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

let ctx: TestDb

beforeEach(async () => {
  ctx = await createTestDb()
})

afterEach(async () => {
  await ctx.client.close()
})

const person = (workosUserId: string, externalId: string | null) => ({ workosUserId, externalId })

describe('ownerForUser', () => {
  it('links the WorkOS user to the seeded row with the same key on the first sign-in', async () => {
    const seeded = await createUser(ctx.db, 'gary')
    const id = await ownerForUser(ctx.db, person('wos_gary', 'gary'))
    expect(id).toBe(seeded)
    const [row] = await ctx.db.select().from(users)
    expect(row).toMatchObject({ externalKey: 'gary', workosUserId: 'wos_gary' })
  })

  it('returns the same owner on later sign-ins of the same WorkOS user', async () => {
    await createUser(ctx.db, 'gary')
    const first = await ownerForUser(ctx.db, person('wos_gary', 'gary'))
    expect(await ownerForUser(ctx.db, person('wos_gary', 'gary'))).toBe(first)
    expect(await ctx.db.select().from(users)).toHaveLength(1)
  })

  it('refuses a key that was never seeded, and creates no row', async () => {
    await expect(ownerForUser(ctx.db, person('wos_new', 'stranger'))).rejects.toBeInstanceOf(AccountError)
    expect(await ctx.db.select().from(users)).toHaveLength(0)
  })

  it('refuses a WorkOS user that has no key', async () => {
    await createUser(ctx.db, 'gary')
    await expect(ownerForUser(ctx.db, person('wos_x', null))).rejects.toBeInstanceOf(AccountError)
  })

  it('refuses a key already linked to a different WorkOS user', async () => {
    await createUser(ctx.db, 'gary', 'wos_gary')
    await expect(ownerForUser(ctx.db, person('wos_other', 'gary'))).rejects.toBeInstanceOf(AccountError)
  })

  it('keeps two owners apart: each key gets its own row', async () => {
    await createUser(ctx.db, 'gary')
    await createUser(ctx.db, 'mira')
    const gary = await ownerForUser(ctx.db, person('wos_gary', 'gary'))
    const mira = await ownerForUser(ctx.db, person('wos_mira', 'mira'))
    expect(gary).not.toBe(mira)
  })

  it('the users table has no username and no password column', async () => {
    const { rows } = await ctx.client.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = 'users'`,
    )
    const names = rows.map((r) => r.column_name)
    expect(names).not.toContain('username')
    expect(names).not.toContain('password_hash')
    expect(names).toEqual(expect.arrayContaining(['external_key', 'workos_user_id']))
  })
})

describe('seedOwners', () => {
  it('creates one row per key, and running it again changes nothing', async () => {
    await seedOwners(ctx.db, ['gary', 'mira'])
    await seedOwners(ctx.db, ['gary', 'mira'])
    const keys = (await ctx.db.select().from(users)).map((r) => r.externalKey).sort()
    expect(keys).toEqual(['gary', 'mira'])
  })
})
