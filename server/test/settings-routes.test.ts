import type { Server } from 'node:http'
import { emailOf, fakeSession, sessionCookie } from './support/session.ts'
import { createProviderRegistry } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.ts'
import { createUser } from '../src/data/users.ts'
import { loadPipelineConfig } from '../src/pipeline/config.ts'
import { createPipelineSearch } from '../src/openalex/pipeline-search.ts'
import { openAlexConfig } from '../src/openalex/config.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

const ALICE = { name: 'alice', password: 'alice-test-password' }
const BOB = { name: 'bob', password: 'bob-test-password' }

const OFFERED = ['anthropic:claude-haiku-5-5', 'anthropic:claude-sonnet-5-5', 'anthropic:claude-opus-5-5']
const DEFAULTS = {
  structure: { model: 'anthropic:claude-haiku-5-5', effort: 'low' },
  plan: { model: 'anthropic:claude-haiku-5-5', effort: 'low' },
  select: { model: 'anthropic:claude-sonnet-5-5', effort: 'medium' },
}

let ctx: TestDb
let server: Server
let base: string

async function get(pathname: string, user?: { name: string; password: string }) {
  return fetch(`${base}${pathname}`, { headers: user ? { Cookie: sessionCookie(user) } : {} })
}

async function send(method: string, pathname: string, body?: unknown, user?: { name: string; password: string }) {
  const headers: Record<string, string> = {}
  if (user) headers.Cookie = sessionCookie(user)
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  return fetch(`${base}${pathname}`, {
    method,
    headers,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
}

beforeAll(async () => {
  ctx = await createTestDb()
  await createUser(ctx.db, emailOf(ALICE.name))
  await createUser(ctx.db, emailOf(BOB.name))
  const model = new MockLanguageModelV4({ modelId: 'unused' })
  const app = createApp({
    session: fakeSession(),
    secureCookie: false,
    appOrigin: 'http://127.0.0.1',
    webDistDir: '/nonexistent',
    ping: async () => {},
    db: ctx.db,
    pipeline: {
      config: loadPipelineConfig({}),
      registry: createProviderRegistry({ anthropic: { specificationVersion: 'v4', languageModel: () => model } as never }),
      search: createPipelineSearch(async () => ({ results: [] }), openAlexConfig({})),
    },
  })
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
}, 60_000)

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  await ctx.client.close()
})

describe('AC7: GET /api/settings', () => {
  it('rejects a request without credentials', async () => {
    expect((await get('/api/settings')).status).toBe(401)
  })

  it('returns the env defaults for each stage when the owner has saved nothing, and the offered models', async () => {
    const res = await get('/api/settings', ALICE)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ stages: DEFAULTS, models: OFFERED })
  })
})

describe('AC7: PUT /api/settings/:stage', () => {
  it('saves the model and effort for that stage, for that owner only, and returns them', async () => {
    const res = await send('PUT', '/api/settings/plan', { model: 'anthropic:claude-opus-5-5', effort: 'high' }, ALICE)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ model: 'anthropic:claude-opus-5-5', effort: 'high' })

    const alice = (await (await get('/api/settings', ALICE)).json()) as { stages: typeof DEFAULTS }
    expect(alice.stages.plan).toEqual({ model: 'anthropic:claude-opus-5-5', effort: 'high' })
    expect(alice.stages.structure).toEqual(DEFAULTS.structure)

    const bob = (await (await get('/api/settings', BOB)).json()) as { stages: typeof DEFAULTS }
    expect(bob.stages.plan).toEqual(DEFAULTS.plan)
  })

  it('updates an existing saved choice', async () => {
    await send('PUT', '/api/settings/plan', { model: 'anthropic:claude-haiku-5-5', effort: 'medium' }, ALICE)
    const alice = (await (await get('/api/settings', ALICE)).json()) as { stages: typeof DEFAULTS }
    expect(alice.stages.plan).toEqual({ model: 'anthropic:claude-haiku-5-5', effort: 'medium' })
  })

  it('answers 400 for an unknown stage, a model not offered, or an effort outside low, medium and high', async () => {
    expect((await send('PUT', '/api/settings/write', { model: 'anthropic:claude-haiku-5-5', effort: 'low' }, ALICE)).status).toBe(400)
    expect((await send('PUT', '/api/settings/plan', { model: 'anthropic:claude-unknown-9', effort: 'low' }, ALICE)).status).toBe(400)
    expect((await send('PUT', '/api/settings/plan', { model: 'anthropic:claude-haiku-5-5', effort: 'extreme' }, ALICE)).status).toBe(400)
    expect((await send('PUT', '/api/settings/plan', { model: 'anthropic:claude-haiku-5-5' }, ALICE)).status).toBe(400)
    expect((await send('PUT', '/api/settings/plan', '{not json', ALICE)).status).toBe(400)
    const alice = (await (await get('/api/settings', ALICE)).json()) as { stages: typeof DEFAULTS }
    expect(alice.stages.plan).toEqual({ model: 'anthropic:claude-haiku-5-5', effort: 'medium' })
  })

  it('rejects a request without credentials', async () => {
    expect((await send('PUT', '/api/settings/plan', { model: 'anthropic:claude-haiku-5-5', effort: 'low' })).status).toBe(401)
  })
})
