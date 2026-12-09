import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { basicAuth, createUser } from '../src/data/users.ts'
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
})
