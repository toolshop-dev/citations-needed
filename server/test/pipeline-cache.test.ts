import { readFileSync } from 'node:fs'
import type { Server } from 'node:http'
import path from 'node:path'
import { createProviderRegistry } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.ts'
import { createArgument } from '../src/data/argument.ts'
import { createUser } from '../src/data/users.ts'
import { listClaims, storeClaimTree } from '../src/data/claim.ts'
import { loadPipelineConfig } from '../src/pipeline/config.ts'
import type { PipelineServices } from '../src/pipeline/routes.ts'
import { createPipelineSearch } from '../src/openalex/pipeline-search.ts'
import { openAlexConfig } from '../src/openalex/config.ts'
import type { JsonGet } from '../src/openalex/client.ts'
import { fakeSession, sessionCookie } from './support/session.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

const ALICE = { name: 'alice' }
const BOB = { name: 'bob' }

const PLAN_REPLY = '{"searches":[{"query":"tea calm"}]}'
const SELECT_REPLY = '{"selected":[],"fallback_searches":[]}'
// The structure reply can change between calls, so a bypass re-run is visible in the stored response.
let structureReply = JSON.stringify({
  claims: [{ id: 'c1', text: 'Tea calms.', evidence: 'none', note: '', recency: 'either', sub_claims: [] }],
})

const calls: string[] = []

const model = new MockLanguageModelV4({
  modelId: 'mock-model',
  doGenerate: async (options) => {
    const prompt = JSON.stringify(options.prompt)
    const text = prompt.includes('turn a rough')
      ? structureReply
      : prompt.includes('A writer is building an argument')
        ? PLAN_REPLY
        : SELECT_REPLY
    calls.push(prompt.includes('turn a rough') ? 'structure' : prompt.includes('A writer is building an argument') ? 'plan' : 'select')
    return {
      content: [{ type: 'text', text }],
      finishReason: { unified: 'stop', raw: undefined },
      usage: {
        inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: 1, text: 1, reasoning: undefined },
      },
      warnings: [],
    }
  },
})

const pipelineConfig = loadPipelineConfig({
  PIPELINE_STRUCTURE_MODEL: 'fake:model',
  PIPELINE_PLAN_MODEL: 'fake:model',
  PIPELINE_SELECT_MODEL: 'fake:model',
})

// One recorded work for every keyword search, so the reading has candidates and a select stage runs.
const recorded = JSON.parse(readFileSync(path.resolve(import.meta.dirname, 'fixtures/openalex-work-full.json'), 'utf8'))
const openAlexOneWork: JsonGet = async (_url, query) => ({
  results: query.some(([name]) => name === 'search') ? [recorded] : [],
})

const services: PipelineServices = {
  config: pipelineConfig,
  registry: createProviderRegistry({ fake: { specificationVersion: 'v4' as const, languageModel: () => model } as never }),
  search: createPipelineSearch(openAlexOneWork, openAlexConfig({})),
}

let ctx: TestDb
let server: Server
let base: string
let aliceId: number
let bobId: number

async function post(pathname: string, user: { name: string }) {
  return fetch(`${base}${pathname}`, { method: 'POST', headers: { Cookie: sessionCookie(user) } })
}

async function structureCalls(): Promise<number> {
  return calls.filter((c) => c === 'structure').length
}

beforeAll(async () => {
  ctx = await createTestDb()
  await createUser(ctx.db, 'wos_alice')
  await createUser(ctx.db, 'wos_bob')
  aliceId = (await ctx.db.query.users.findFirst({ where: (u, { eq }) => eq(u.workosUserId, 'wos_alice') }))!.id
  bobId = (await ctx.db.query.users.findFirst({ where: (u, { eq }) => eq(u.workosUserId, 'wos_bob') }))!.id
  const app = createApp({
    session: fakeSession(),
    secureCookie: false,
    appOrigin: 'http://127.0.0.1',
    webDistDir: import.meta.dirname,
    ping: async () => {},
    db: ctx.db,
    pipeline: services,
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

describe('POST /api/arguments/:id/structure: the model cache (A1, A3, A5)', () => {
  it('A1: two identical structure requests make one model call, and the second is a cache hit with the same claims', async () => {
    const argumentId = await createArgument(ctx.db, aliceId, 'Tea', 'Tea calms. A cache test argument A1.')
    const before = await structureCalls()

    const first = (await (await post(`/api/arguments/${argumentId}/structure`, ALICE)).json()) as {
      claims: Array<{ text: string }>
      stage: { cached: boolean; calledAt: string }
    }
    const second = (await (await post(`/api/arguments/${argumentId}/structure`, ALICE)).json()) as {
      claims: Array<{ text: string }>
      stage: { cached: boolean; calledAt: string }
    }

    expect(await structureCalls() - before).toBe(1)
    expect(second.stage.cached).toBe(true)
    expect(second.claims.map((c) => c.text)).toEqual(first.claims.map((c) => c.text))
  })

  it('A3: a bypass re-run makes a new model call and replaces the one cache row for the key with the new response and time', async () => {
    // A reply that does not parse is cached but stores no claims, so the argument still has none and a bypass is allowed.
    const argumentId = await createArgument(ctx.db, aliceId, 'Tea', 'Tea calms. A cache test argument A3.')
    const rowsFor = async () =>
      (await ctx.client.query<{ response: string; created_at: string }>(
        `select response, created_at::text from model_cache where owner_id = $1 and stage = 'structure' and response like $2`,
        [aliceId, '%A3-marker%'],
      )).rows
    try {
      structureReply = 'A3-marker not json'
      expect((await post(`/api/arguments/${argumentId}/structure`, ALICE)).status).toBe(502)
      const [stored] = await rowsFor()
      expect(stored.response).toContain('A3-marker not json')

      structureReply = JSON.stringify({ claims: [{ id: 'c1', text: 'A3-marker second.', evidence: 'none', note: '', recency: 'either', sub_claims: [] }] })
      const before = await structureCalls()
      const res = await post(`/api/arguments/${argumentId}/structure?bypassCache=true`, ALICE)
      expect(res.status).toBe(200)

      expect(await structureCalls() - before).toBe(1)
      const after = await rowsFor()
      expect(after).toHaveLength(1)
      expect(after[0].response).toContain('A3-marker second.')
      expect(after[0].created_at).not.toBe(stored.created_at)
    } finally {
      structureReply = JSON.stringify({
        claims: [{ id: 'c1', text: 'Tea calms.', evidence: 'none', note: '', recency: 'either', sub_claims: [] }],
      })
    }
  })

  it('A5: another owner with the identical argument text makes their own model call', async () => {
    const text = 'Tea calms. A cache test argument A5.'
    const alice = await createArgument(ctx.db, aliceId, 'Tea', text)
    const bob = await createArgument(ctx.db, bobId, 'Tea', text)
    await post(`/api/arguments/${alice}/structure`, ALICE)

    const before = await structureCalls()
    const res = (await (await post(`/api/arguments/${bob}/structure`, BOB)).json()) as { stage: { cached: boolean } }
    expect(await structureCalls() - before).toBe(1)
    expect(res.stage.cached).toBe(false)
  })
})

describe('POST /api/arguments/:id/structure: an argument that already has claims (B-1)', () => {
  it('a plain repeat structure request on a cache hit must not store a second claim tree', async () => {
    const argumentId = await createArgument(ctx.db, aliceId, 'Tea', 'Tea calms. A cache test argument B1.')
    const first = (await (await post(`/api/arguments/${argumentId}/structure`, ALICE)).json()) as {
      claims: Array<{ id: string }>
    }
    const second = (await (await post(`/api/arguments/${argumentId}/structure`, ALICE)).json()) as {
      claims: Array<{ id: string; text: string; evidence: string; note: string; recency: string; sub_claims: string[] }>
      stage: { cached: boolean }
    }

    expect((await listClaims(ctx.db, aliceId, argumentId))).toHaveLength(1)
    expect(second.stage.cached).toBe(true)
    expect(second.claims.map((c) => c.id)).toEqual(first.claims.map((c) => c.id))
    expect(second.claims[0]).toEqual({ id: first.claims[0].id, text: 'Tea calms.', evidence: 'none', note: '', recency: 'either', sub_claims: [] })
  })

  it('a bypass request on an argument that already has claims answers 409 before any model call, and stores nothing', async () => {
    const argumentId = await createArgument(ctx.db, aliceId, 'Tea', 'Tea calms. A cache test argument B1 bypass.')
    await post(`/api/arguments/${argumentId}/structure`, ALICE)
    const before = await structureCalls()

    const res = await post(`/api/arguments/${argumentId}/structure?bypassCache=true`, ALICE)

    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'argument already has claims', requestId: res.headers.get('x-request-id') })
    expect(await structureCalls() - before).toBe(0)
    expect(await listClaims(ctx.db, aliceId, argumentId)).toHaveLength(1)
  })

  it('a structure request on an argument with no claims still stores a tree', async () => {
    const argumentId = await createArgument(ctx.db, aliceId, 'Tea', 'Tea calms. A cache test argument B1 fresh.')
    expect(await listClaims(ctx.db, aliceId, argumentId)).toHaveLength(0)

    const res = await post(`/api/arguments/${argumentId}/structure`, ALICE)

    expect(res.status).toBe(200)
    expect(await listClaims(ctx.db, aliceId, argumentId)).toHaveLength(1)
  })
})

describe('POST /api/claims/:id/reading: the model cache (A4)', () => {
  it('A4: a second reading for the same claim makes no plan or select call, reports both stages as cached, and GET returns the same stages', async () => {
    const argumentId = await createArgument(ctx.db, aliceId, 'Tea', 'Tea calms. A cache test argument A4.')
    const seeded = await storeClaimTree(ctx.db, aliceId, argumentId, [
      { id: 'p', text: 'Tea calms the drinker, a cache test claim A4.', evidence: 'none', note: '', recency: 'either', sub_claims: [] },
    ])
    const claimId = seeded.get('p')!

    const firstRes = await fetch(`${base}/api/claims/${claimId}/reading`, { method: 'POST', headers: { Cookie: sessionCookie(ALICE) } })
    const first = (await firstRes.json()) as { stages: { plan: { cached: boolean }; select: { cached: boolean } | null } }
    expect(first.stages.plan.cached).toBe(false)

    const before = calls.length
    const secondRes = await fetch(`${base}/api/claims/${claimId}/reading`, { method: 'POST', headers: { Cookie: sessionCookie(ALICE) } })
    const second = (await secondRes.json()) as { stages: { plan: { cached: boolean }; select: { cached: boolean } | null } }
    expect(calls.slice(before)).toEqual([])
    expect(second.stages.plan.cached).toBe(true)
    expect(second.stages.select?.cached).toBe(true)

    const got = (await (await fetch(`${base}/api/claims/${claimId}/reading`, { headers: { Cookie: sessionCookie(ALICE) } })).json()) as {
      stages: unknown
    }
    expect(got.stages).toEqual(second.stages)
  })
})

describe('the structure source on the argument (structure_source_json)', () => {
  type Source = { cached: boolean; calledAt: string }
  const storedSource = async (argumentId: number): Promise<unknown> =>
    (await ctx.client.query<{ structure_source_json: unknown }>(
      `select structure_source_json from argument where id = $1`,
      [argumentId],
    )).rows[0].structure_source_json
  const getArgumentBody = async (argumentId: number) =>
    (await (await fetch(`${base}/api/arguments/${argumentId}`, { headers: { Cookie: sessionCookie(ALICE) } })).json()) as {
      structureSource: Source | null
    }

  it('a structure run that stores the claim tree saves its stage source, and GET returns it', async () => {
    const argumentId = await createArgument(ctx.db, aliceId, 'Tea', 'Tea calms. A structure source test S1.')
    const res = (await (await post(`/api/arguments/${argumentId}/structure`, ALICE)).json()) as { stage: Source }

    expect(await storedSource(argumentId)).toEqual({ cached: false, calledAt: res.stage.calledAt })
    expect((await getArgumentBody(argumentId)).structureSource).toEqual(res.stage)
  })

  it('a repeat structure request that answers with the stored claims does not overwrite the saved source', async () => {
    const argumentId = await createArgument(ctx.db, aliceId, 'Tea', 'Tea calms. A structure source test S3.')
    const first = (await (await post(`/api/arguments/${argumentId}/structure`, ALICE)).json()) as { stage: Source }
    const saved = await storedSource(argumentId)

    const second = (await (await post(`/api/arguments/${argumentId}/structure`, ALICE)).json()) as { stage: Source }

    expect(second.stage.cached).toBe(true)
    expect(await storedSource(argumentId)).toEqual(saved)
    expect(saved).toEqual({ cached: false, calledAt: first.stage.calledAt })
    expect((await getArgumentBody(argumentId)).structureSource).toEqual({ cached: false, calledAt: first.stage.calledAt })
  })

  it('GET returns structureSource null when none was recorded, and null for a stored value of the wrong shape', async () => {
    const argumentId = await createArgument(ctx.db, aliceId, 'Tea', 'Tea calms. A structure source test S4.')
    expect((await getArgumentBody(argumentId)).structureSource).toBeNull()

    await ctx.client.query(`update argument set structure_source_json = '{"cached":"yes","calledAt":5}' where id = $1`, [argumentId])
    expect((await getArgumentBody(argumentId)).structureSource).toBeNull()
  })
})
