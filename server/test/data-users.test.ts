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

const person = (workosUserId: string, email: string, emailVerified = true) => ({ workosUserId, email, emailVerified })

describe('ownerForUser', () => {
  it('creates an owner row on the first sign-in of an account with no row yet', async () => {
    const id = await ownerForUser(ctx.db, person('wos_new', 'new@example.test'))
    const [row] = await ctx.db.select().from(users)
    expect(row).toMatchObject({ id, username: 'new@example.test', workosUserId: 'wos_new' })
  })

  it('adopts a row the owner created by hand, matched by email, and saves the WorkOS ID on it', async () => {
    const created = await createUser(ctx.db, 'Alice@Example.Test')
    const id = await ownerForUser(ctx.db, person('wos_alice', 'alice@example.test'))
    expect(id).toBe(created)
    const [row] = await ctx.db.select().from(users)
    expect(row.workosUserId).toBe('wos_alice')
  })

  it('returns the same owner for the same WorkOS user on later sign-ins', async () => {
    const first = await ownerForUser(ctx.db, person('wos_alice', 'alice@example.test'))
    expect(await ownerForUser(ctx.db, person('wos_alice', 'alice@example.test'))).toBe(first)
    const rows = await ctx.db.select().from(users)
    expect(rows).toHaveLength(1)
  })

  it('refuses an email already linked to a different WorkOS user, and creates no row', async () => {
    await createUser(ctx.db, 'alice@example.test', 'wos_alice')
    await expect(ownerForUser(ctx.db, person('wos_other', 'alice@example.test'))).rejects.toThrow(/already linked/)
    expect(await ctx.db.select().from(users)).toHaveLength(1)
  })

  it('refuses an unverified email: it neither claims an owner row nor creates one', async () => {
    await createUser(ctx.db, 'alice@example.test')
    await expect(ownerForUser(ctx.db, person('wos_mallory', 'alice@example.test', false))).rejects.toThrow(/not verified/)
    const rows = await ctx.db.select().from(users)
    expect(rows).toHaveLength(1)
    expect(rows[0].workosUserId).toBeNull()
    await expect(ownerForUser(ctx.db, person('wos_new', 'new@example.test', false))).rejects.toThrow(/not verified/)
    expect(await ctx.db.select().from(users)).toHaveLength(1)
  })

  it('a refused account is an AccountError, which the gate answers with 403', async () => {
    const { AccountError } = await import('../src/data/users.ts')
    await createUser(ctx.db, 'alice@example.test', 'wos_alice')
    await expect(ownerForUser(ctx.db, person('wos_other', 'alice@example.test'))).rejects.toBeInstanceOf(AccountError)
  })

  it('keeps two accounts apart: each WorkOS user gets its own owner', async () => {
    const alice = await ownerForUser(ctx.db, person('wos_alice', 'alice@example.test'))
    const bob = await ownerForUser(ctx.db, person('wos_bob', 'bob@example.test'))
    expect(alice).not.toBe(bob)
  })

  it('the users table stores no password: the password_hash column is gone', async () => {
    const { rows } = await ctx.client.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = 'users'`,
    )
    const names = rows.map((r) => r.column_name)
    expect(names).not.toContain('password_hash')
    expect(names).toContain('workos_user_id')
  })
})
