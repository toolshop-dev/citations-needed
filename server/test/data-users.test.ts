import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { basicAuth, createUser, ensureUsers } from '../src/data/users.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

let ctx: TestDb

beforeEach(async () => {
  ctx = await createTestDb()
})

afterEach(async () => {
  await ctx.client.close()
})

function basic(user: string, pass: string): string {
  return `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`
}

describe('users', () => {
  it('basicAuth returns the user id for valid credentials and undefined for every invalid header', async () => {
    const alice = await createUser(ctx.db, 'alice', 'correct horse')
    const bob = await createUser(ctx.db, 'bob', 'battery staple')

    expect(await basicAuth(ctx.db, basic('alice', 'correct horse'))).toBe(alice)
    expect(await basicAuth(ctx.db, basic('bob', 'battery staple'))).toBe(bob)

    expect(await basicAuth(ctx.db, basic('alice', 'wrong')), 'wrong password').toBeUndefined()
    expect(await basicAuth(ctx.db, basic('carol', 'correct horse')), 'unknown user').toBeUndefined()
    expect(await basicAuth(ctx.db, 'Basic !!!not-base64!!!'), 'malformed base64').toBeUndefined()
    const noColon = Buffer.from('alicecorrect horse').toString('base64')
    expect(await basicAuth(ctx.db, `Basic ${noColon}`), 'no colon').toBeUndefined()
    expect(await basicAuth(ctx.db, 'Bearer some-token'), 'non-Basic scheme').toBeUndefined()
    expect(await basicAuth(ctx.db, ''), 'empty header').toBeUndefined()
  })

  it('a stored password is an argon2 PHC string, not the plain password', async () => {
    const id = await createUser(ctx.db, 'alice', 'correct horse')
    const { rows } = await ctx.client.query<{ password_hash: string }>(
      'select password_hash from users where id = $1',
      [id],
    )
    const stored = rows[0].password_hash
    expect(stored).not.toBe('correct horse')
    expect(stored.startsWith('$argon2'), `expected a PHC argon2 string, got ${stored}`).toBe(true)
  })

  it('ensureUsers creates each configured user once, and a changed password replaces the old one', async () => {
    await ensureUsers(ctx.db, [{ name: 'alice', password: 'first password' }, { name: 'bob', password: 'bob password' }])
    const alice = await basicAuth(ctx.db, basic('alice', 'first password'))
    expect(alice, 'created').toBeDefined()

    await ensureUsers(ctx.db, [{ name: 'alice', password: 'second password' }, { name: 'bob', password: 'bob password' }])

    expect(await basicAuth(ctx.db, basic('alice', 'first password')), 'old password').toBeUndefined()
    expect(await basicAuth(ctx.db, basic('alice', 'second password')), 'new password').toBe(alice)
    expect(await basicAuth(ctx.db, basic('bob', 'bob password'))).toBeDefined()
    const { rows } = await ctx.client.query<{ n: number }>('select count(*)::int as n from users')
    expect(rows[0].n).toBe(2)
  })
})
