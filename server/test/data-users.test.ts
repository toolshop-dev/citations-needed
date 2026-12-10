import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createUser, ownerForUser } from '../src/data/users.ts'
import { users } from '../src/db/schema.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

let ctx: TestDb

beforeEach(async () => {
  ctx = await createTestDb()
})

afterEach(async () => {
  await ctx.client.close()
})

describe('ownerForUser', () => {
  it('creates an owner row on the first sign-in of a WorkOS user', async () => {
    const id = await ownerForUser(ctx.db, { workosUserId: 'wos_gary' })
    const [row] = await ctx.db.select().from(users)
    expect(row).toMatchObject({ id, workosUserId: 'wos_gary' })
  })

  it('returns the same owner on later sign-ins of the same WorkOS user', async () => {
    const first = await ownerForUser(ctx.db, { workosUserId: 'wos_gary' })
    expect(await ownerForUser(ctx.db, { workosUserId: 'wos_gary' })).toBe(first)
    expect(await ctx.db.select().from(users)).toHaveLength(1)
  })

  it('gives each WorkOS user its own owner', async () => {
    const gary = await ownerForUser(ctx.db, { workosUserId: 'wos_gary' })
    const mira = await ownerForUser(ctx.db, { workosUserId: 'wos_mira' })
    expect(gary).not.toBe(mira)
  })

  it('returns an existing owner created by createUser', async () => {
    const seeded = await createUser(ctx.db, 'wos_gary')
    expect(await ownerForUser(ctx.db, { workosUserId: 'wos_gary' })).toBe(seeded)
  })

  it('the users table has no username, password or owner-key column', async () => {
    const { rows } = await ctx.client.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = 'users'`,
    )
    const names = rows.map((r) => r.column_name)
    expect(names).not.toContain('username')
    expect(names).not.toContain('password_hash')
    expect(names).not.toContain('external_key')
    expect(names).toContain('workos_user_id')
  })
})
