import { createProviderRegistry } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadPipelineConfig, type PipelineConfig } from '../src/pipeline/config.ts'
import { createModelRegistry } from '../src/pipeline/provider.ts'
import { callStage } from '../src/pipeline/stage.ts'
import { createUser } from '../src/data/users.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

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

// A provider that returns the given model for any model id.
function providerFor(model: MockLanguageModelV4) {
  return { specificationVersion: 'v4' as const, languageModel: () => model } as never
}

const config: PipelineConfig = {
  structure: { model: 'fake:fake-model', effort: 'high' },
  plan: { model: 'fake:fake-model', effort: 'low' },
  select: { model: 'fake:fake-model', effort: 'medium' },
}

describe('callStage', () => {
  it('resolves the model from provider:model, sends the prompt, and passes the stage effort', async () => {
    const model = mockModel('the reply')
    const registry = createProviderRegistry({ fake: providerFor(model) })

    const result = await callStage('structure', 'PROMPT TEXT', { config, registry })

    expect(result).toEqual({ text: 'the reply', cached: false, calledAt: expect.any(String) })
    expect(model.doGenerateCalls).toHaveLength(1)
    const call = model.doGenerateCalls[0]
    expect(call.providerOptions).toEqual({ fake: { effort: 'high' } })
    expect(JSON.stringify(call.prompt)).toContain('PROMPT TEXT')
  })

  it('sends a provider change to the provider named in config, with no code change', async () => {
    const fake = mockModel('from fake')
    const other = mockModel('from other')
    const registry = createProviderRegistry({
      fake: providerFor(fake),
      other: providerFor(other),
    })
    const env = {
      PIPELINE_STRUCTURE_MODEL: 'other:model-x',
      PIPELINE_STRUCTURE_EFFORT: 'low',
      PIPELINE_PLAN_MODEL: 'fake:fake-model',
      PIPELINE_SELECT_MODEL: 'fake:fake-model',
    }

    const result = await callStage('structure', 'PROMPT', { config: loadPipelineConfig(env), registry })

    expect(result.text).toBe('from other')
    expect(other.doGenerateCalls).toHaveLength(1)
    expect(fake.doGenerateCalls).toHaveLength(0)
  })

  it('resolves anthropic:<model> through the real Anthropic provider without a network call', () => {
    const registry = createModelRegistry({ anthropicApiKey: 'placeholder-key' })
    const model = registry.languageModel('anthropic:claude-haiku-5-5')
    expect(model.modelId).toBe('claude-haiku-5-5')
  })

  describe('with the model cache', () => {
    let ctx: TestDb
    let ownerId: number

    beforeAll(async () => {
      ctx = await createTestDb()
      await createUser(ctx.db, 'wos_cache_owner')
      ownerId = (await ctx.db.query.users.findFirst({ where: (u, { eq }) => eq(u.workosUserId, 'wos_cache_owner') }))!.id
    })

    afterAll(async () => {
      await ctx.client.close()
    })

    it('A2: a prompt that differs by one character makes a second model call and is not a cache hit', async () => {
      const model = mockModel('reply')
      const registry = createProviderRegistry({ fake: providerFor(model) })
      const settings = { config, registry, cache: { db: ctx.db, ownerId, bypass: false } }

      const first = await callStage('structure', 'Argument text A.', settings)
      const second = await callStage('structure', 'Argument text B.', settings)

      expect(model.doGenerateCalls).toHaveLength(2)
      expect(first.cached).toBe(false)
      expect(second.cached).toBe(false)
    })

    it('N-1: a reply with a NUL byte still succeeds, returns the reply without the NUL, and stores no NUL', async () => {
      const model = mockModel('before\u0000after')
      const registry = createProviderRegistry({ fake: providerFor(model) })
      const settings = { config, registry, cache: { db: ctx.db, ownerId, bypass: false } }

      const result = await callStage('plan', 'Prompt with a NUL reply N1.', settings)

      expect(result.text).toBe('beforeafter')
      const { rows } = await ctx.client.query<{ response: string }>(`select response from model_cache where owner_id = $1 and response like $2`, [ownerId, '%before%after%'])
      expect(rows).toHaveLength(1)
      expect(rows[0].response).toBe('beforeafter')
      expect(rows[0].response.includes('\u0000')).toBe(false)
    })
  })
})
