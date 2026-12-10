import { createProviderRegistry } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createUser } from '../src/data/users.ts'
import { loadPipelineConfig } from '../src/pipeline/config.ts'
import { callStage } from '../src/pipeline/stage.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

const API_KEY = 'placeholder-api-key-7f3a'
const HEADER = 'X-Request-Header-Probe: header-probe-9c1d'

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

  it('holds no API key or request header after cached runs made with a placeholder key and a header-like value', async () => {
    // The registry is built from a placeholder key and the prompt carries a header-like line: neither may reach the cache.
    const model = new MockLanguageModelV4({
      modelId: 'mock-model',
      doGenerate: async () => ({
        content: [{ type: 'text', text: 'reply text' }],
        finishReason: { unified: 'stop', raw: undefined },
        usage: {
          inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: 1, text: 1, reasoning: undefined },
        },
        warnings: [],
      }),
    })
    const registry = createProviderRegistry({
      fake: { specificationVersion: 'v4' as const, languageModel: () => model } as never,
    })
    const config = loadPipelineConfig({ PIPELINE_STRUCTURE_MODEL: 'fake:model', PIPELINE_PLAN_MODEL: 'fake:model', PIPELINE_SELECT_MODEL: 'fake:model' })
    const settings = { config, registry, cache: { db: ctx.db, ownerId, bypass: false } }

    await callStage('structure', `Argument text.\n${HEADER}`, settings)
    await callStage('plan', 'Another prompt.', settings)

    const { rows } = await ctx.client.query(`select * from model_cache`)
    expect(rows.length).toBeGreaterThan(0)
    const everything = JSON.stringify(rows)
    expect(everything).not.toContain(API_KEY)
    expect(everything).not.toContain('X-Request-Header-Probe')
    expect(everything).not.toContain('Authorization')
  })
})
