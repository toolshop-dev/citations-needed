import { createProviderRegistry } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { PipelineConfig } from '../src/pipeline/config.ts'
import { callStage } from '../src/pipeline/stage.ts'
import { createUser } from '../src/data/users.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

// A secret-looking marker. If the cache stored request data, the marker or an auth header name would show up in a row.
const MARKER = 'sk-test-SECRET-MARKER-42'
const SECRET_HEADER = `x-api-key: ${MARKER}`

// Each reply is different, so the test can tell which call stored which row.
function mockModel(text: string) {
  return new MockLanguageModelV4({
    modelId: 'mock-model',
    doGenerate: async () => ({
      content: [{ type: 'text', text }],
      finishReason: { unified: 'stop', raw: undefined },
      usage: {
        inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: 1, text: 1, reasoning: undefined },
      },
      warnings: [],
    }),
  })
}

// The provider holds the key in its closure, as a real client would, so the key is in the request path
// but never passed to callStage or to the cache.
function providerFor(model: MockLanguageModelV4) {
  return { specificationVersion: 'v4' as const, languageModel: () => model, apiKey: SECRET_HEADER } as never
}

const config: PipelineConfig = {
  structure: { model: 'fake:fake-model', effort: 'high' },
  plan: { model: 'fake:fake-model', effort: 'low' },
  select: { model: 'fake:fake-model', effort: 'medium' },
}

describe('model_cache table contents (acceptance: no API key or request header is stored)', () => {
  let ctx: TestDb
  let ownerId: number

  beforeAll(async () => {
    ctx = await createTestDb()
    await createUser(ctx.db, 'wos_cache_contents')
    ownerId = (await ctx.db.query.users.findFirst({ where: (u, { eq }) => eq(u.workosUserId, 'wos_cache_contents') }))!.id
  }, 60_000)

  afterAll(async () => {
    await ctx.client.close()
  })

  it('stores only the key, stage and reply text for real structure, plan and bypass calls', async () => {
    // Prompts carry the marker, so it is hashed into each key. The reply texts are the mock replies exactly.
    const structureReply = 'structure reply'
    const planReply = 'plan reply'
    const bypassReply = 'bypass reply'
    const cached = { db: ctx.db, ownerId, bypass: false }

    await callStage('structure', `Structure prompt ${SECRET_HEADER}`, {
      config,
      registry: createProviderRegistry({ fake: providerFor(mockModel(structureReply)) }),
      cache: cached,
    })
    await callStage('plan', `Plan prompt ${SECRET_HEADER}`, {
      config,
      registry: createProviderRegistry({ fake: providerFor(mockModel(planReply)) }),
      cache: cached,
    })
    // A bypass call writes its reply without a lookup. It uses its own prompt so it adds a row rather than replacing one.
    await callStage('structure', `Bypass prompt ${SECRET_HEADER}`, {
      config,
      registry: createProviderRegistry({ fake: providerFor(mockModel(bypassReply)) }),
      cache: { ...cached, bypass: true },
    })

    // Every column of every row, with no column list, so a column added later is checked too.
    const { rows } = await ctx.client.query<Record<string, unknown>>(`select * from model_cache where owner_id = $1 order by id`, [ownerId])
    expect(rows).toHaveLength(3)

    // (a) No stored value holds the marker or an auth header name in any case. The marker is hashed into key, so it
    // must be absent from plaintext in every column.
    for (const row of rows) {
      for (const [column, value] of Object.entries(row)) {
        const text = String(value).toLowerCase()
        expect(text, `column ${column}`).not.toContain(MARKER.toLowerCase())
        expect(text, `column ${column}`).not.toContain('x-api-key')
        expect(text, `column ${column}`).not.toContain('authorization')
      }
    }

    // (b) Each row's stored response is the mock reply exactly, in the order the calls were made.
    expect(rows.map((r) => r.response)).toEqual([structureReply, planReply, bypassReply])

    // (c) Each row has exactly these keys, and the key is a sha256 hex string (64 hex characters).
    for (const row of rows) {
      expect(Object.keys(row).sort()).toEqual(['created_at', 'id', 'key', 'owner_id', 'response', 'stage'])
      expect(String(row.key)).toMatch(/^[0-9a-f]{64}$/)
    }
  })
})
