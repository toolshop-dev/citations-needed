import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { cacheKey, storeCached } from '../src/data/model-cache.ts'
import { createUser } from '../src/data/users.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

let ctx: TestDb
let ownerId: number

beforeAll(async () => {
  ctx = await createTestDb()
  await createUser(ctx.db, 'wos_cache_secrets')
  ownerId = (await ctx.db.query.users.findFirst({ where: (u, { eq }) => eq(u.workosUserId, 'wos_cache_secrets') }))!.id
}, 60_000)

afterAll(async () => {
  await ctx.client.close()
})

describe('model_cache table (A6)', () => {
  it('has exactly the columns id, owner_id, stage, key, response, created_at', async () => {
    const { rows } = await ctx.client.query<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_schema = 'public' and table_name = 'model_cache' order by ordinal_position`,
    )
    expect(rows.map((r) => r.column_name)).toEqual(['id', 'owner_id', 'stage', 'key', 'response', 'created_at'])
  })

  it('N-5: a store on an existing key keeps the stage of the first call and replaces the response and time', async () => {
    const key = cacheKey('fake:model', 'low', 'N5 prompt, the same for both stages.')
    await storeCached(ctx.db, ownerId, 'structure', key, 'first reply', new Date('2026-01-01T00:00:00Z'))
    await storeCached(ctx.db, ownerId, 'plan', key, 'second reply', new Date('2026-02-01T00:00:00Z'))

    const { rows } = await ctx.client.query<{ stage: string; response: string; created_at: string }>(
      `select stage, response, created_at::text from model_cache where owner_id = $1 and key = $2`,
      [ownerId, key],
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].stage).toBe('structure')
    expect(rows[0].response).toBe('second reply')
    expect(new Date(rows[0].created_at).toISOString()).toBe('2026-02-01T00:00:00.000Z')
  })
})
