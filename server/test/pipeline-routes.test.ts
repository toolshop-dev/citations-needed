import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { fakeSession, sessionCookie } from './support/session.ts'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Server } from 'node:http'
import { APICallError, createProviderRegistry } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.ts'
import { createArgument } from '../src/data/argument.ts'
import { storeClaimTree } from '../src/data/claim.ts'
import { storeReading } from '../src/data/candidate.ts'
import { createUser } from '../src/data/users.ts'
import { run, runCandidate, claim, argument as argumentTable } from '../src/db/schema.ts'
import { createPipelineSearch } from '../src/openalex/pipeline-search.ts'
import { OpenAlexError, type JsonGet } from '../src/openalex/client.ts'
import { openAlexConfig } from '../src/openalex/config.ts'
import { loadPipelineConfig } from '../src/pipeline/config.ts'
import type { PipelineServices } from '../src/pipeline/routes.ts'
import { eq } from 'drizzle-orm'
import { updateClaimText } from '../src/data/claim.ts'
import { createSpan, listSpans } from '../src/data/span.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'
import { setKnownSecrets } from '../src/redact.ts'

const ALICE = { name: 'alice', password: 'alice-test-password' }

function deferredVoid() {
  let resolve!: () => void
  const promise = new Promise<void>((r) => (resolve = r))
  return { promise, resolve }
}
const BOB = { name: 'bob', password: 'bob-test-password' }

const webDistDir = mkdtempSync(path.join(tmpdir(), 'cn-web-'))
writeFileSync(path.join(webDistDir, 'index.html'), 'fixture')
const recorded = JSON.parse(readFileSync(path.resolve(import.meta.dirname, 'fixtures/openalex-work-full.json'), 'utf8'))

const STRUCTURE_REPLY = JSON.stringify({
  claims: [
    { id: 'c1', text: 'Coffee improves focus.', evidence: 'source', note: '', recency: 'either', sub_claims: ['Caffeine blocks adenosine.'] },
    { id: 'c2', text: 'Caffeine blocks adenosine.', evidence: 'statistic', note: 'check the dose', recency: 'recent', sub_claims: [] },
  ],
})
const PLAN_REPLY = '{"searches":[{"query":"caffeine attention"}]}'
const recorded2 = { type: 'article', title: 'Caffeine and attention', authors: 'A. Rivera', year: '2024', venue: 'Journal', citations: 3, abstract: '', url: 'https://example.org/W2741809807', doi: '10.1000/x', accessLabel: 'Open access', openalexId: 'W2741809807' }
const SELECT_REPLY = '{"selected":[{"candidate_id":"k1","why":"reports the effect"}],"fallback_searches":[]}'

// Answers by stage: each prompt contains a line that only its stage's prompt has.
function stageModel(overrides: { fail?: string | Error } = {}) {
  return new MockLanguageModelV4({
    modelId: 'mock-model',
    doGenerate: async (options) => {
      if (overrides.fail) throw typeof overrides.fail === 'string' ? new Error(overrides.fail) : overrides.fail
      const prompt = JSON.stringify(options.prompt)
      const text = prompt.includes('turn a rough')
        ? STRUCTURE_REPLY
        : prompt.includes('A writer is building an argument')
          ? PLAN_REPLY
          : SELECT_REPLY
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
}

function providerFor(model: MockLanguageModelV4) {
  return { specificationVersion: 'v4' as const, languageModel: () => model } as never
}

const pipelineConfig = loadPipelineConfig({
  PIPELINE_STRUCTURE_MODEL: 'fake:model',
  PIPELINE_PLAN_MODEL: 'fake:model',
  PIPELINE_SELECT_MODEL: 'fake:model',
  PIPELINE_SELECT_EFFORT: 'medium',
})

function openAlexRecording(): JsonGet {
  return async (_url, query) => {
    const isKeyword = query.some(([name]) => name === 'search')
    return { results: isKeyword ? [recorded] : [] }
  }
}

let ctx: TestDb
let server: Server
let base: string
let model: MockLanguageModelV4
let argumentId: number
let claimId: number
let aliceId: number
let bobArgumentId: number
let bobId: number

async function startApp(services: PipelineServices) {
  const app = createApp({
    session: fakeSession(),
    secureCookie: false,
    appOrigin: 'http://127.0.0.1',
    webDistDir,
    ping: async () => {},
    db: ctx.db,
    pipeline: services,
  })
  const started = await new Promise<Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  const { port } = started.address() as { port: number }
  return { server: started, base: `http://127.0.0.1:${port}` }
}

const servicesFor = (m: MockLanguageModelV4, get: JsonGet = openAlexRecording()): PipelineServices => ({
  config: pipelineConfig,
  registry: createProviderRegistry({ fake: providerFor(m) }),
  search: createPipelineSearch(get, openAlexConfig({})),
})

beforeAll(async () => {
  ctx = await createTestDb()
  await createUser(ctx.db, 'wos_' + ALICE.name)
  await createUser(ctx.db, 'wos_' + BOB.name)
  const alice = (await ctx.db.query.users.findFirst({ where: (u, { eq }) => eq(u.workosUserId, 'wos_alice') }))!.id
  aliceId = alice
  const bob = (await ctx.db.query.users.findFirst({ where: (u, { eq }) => eq(u.workosUserId, 'wos_bob') }))!.id
  bobId = bob

  argumentId = await createArgument(ctx.db, alice, 'Coffee', 'Coffee improves focus because caffeine blocks adenosine.')
  bobArgumentId = await createArgument(ctx.db, bob, 'Tea', 'Tea is calming.')
  // A claim with one sub-claim, so the reading route has sub-claim text to send.
  const seeded = await storeClaimTree(ctx.db, alice, argumentId, [
    { id: 'p', text: 'Caffeine improves focus.', evidence: 'source', note: '', recency: 'recent', sub_claims: ['Caffeine blocks adenosine receptors.'] },
  ])
  claimId = seeded.get('p')!

  model = stageModel()
  const started = await startApp(servicesFor(model))
  server = started.server
  base = started.base
}, 60_000)

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  await ctx.client.close()
})

async function post(pathname: string, user?: { name: string }) {
  return fetch(`${base}${pathname}`, {
    method: 'POST',
    headers: user ? { Cookie: sessionCookie(user) } : {},
  })
}

describe('pipeline routes: authentication', () => {
  it('rejects a request without credentials', async () => {
    expect((await post(`/api/arguments/${argumentId}/structure`)).status).toBe(401)
  })

  it('rejects a session that belongs to no account', async () => {
    expect((await post(`/api/claims/${claimId}/reading`, { name: 'mallory' })).status).toBe(401)
  })
})

describe('POST /api/arguments/:id/structure', () => {
  it('runs structure for the argument, stores the tree, and answers in the pipeline shape with stored ids', async () => {
    // A fresh argument: the shared one already has a claim from the fixture, and a repeat stores nothing.
    const fresh = await createArgument(ctx.db, aliceId, 'Coffee', 'Coffee improves focus, a route test argument for the tree shape.')
    const before = model.doGenerateCalls.length
    const res = await post(`/api/arguments/${fresh}/structure`, ALICE)
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      claims: Array<{ id: string; text: string; evidence: string; recency: string; sub_claims: string[] }>
      stage: { cached: boolean; calledAt: string }
    }
    const claims = body.claims
    expect(body.stage).toEqual({ cached: false, calledAt: expect.any(String) })
    expect(claims.map((c) => [c.text, c.evidence, c.recency])).toEqual([
      ['Coffee improves focus.', 'source', 'either'],
      ['Caffeine blocks adenosine.', 'statistic', 'recent'],
    ])
    expect(claims[0].sub_claims).toEqual(['Caffeine blocks adenosine.'])
    for (const c of claims) expect(c, 'the structure reply is flat').not.toHaveProperty('parent_id')
    expect(claims[0].id).toMatch(/^\d+$/)
    expect(model.doGenerateCalls.length - before).toBe(1)

    const stored = await ctx.db.select({ id: claim.id, subClaimTexts: claim.subClaimTexts }).from(claim).where(eq(claim.argumentId, fresh))
    expect(stored.map((s) => String(s.id))).toEqual(expect.arrayContaining(claims.map((c) => c.id)))
    expect(stored.find((s) => String(s.id) === claims[0].id)?.subClaimTexts).toEqual(['Caffeine blocks adenosine.'])
  })

  it('re-finds the argument\'s spans against its stored text when it is structured: a moved passage follows, a changed one is lost', async () => {
    // The stored text is changed under the span's offsets, as a later edit would leave it.
    const moved = await createArgument(ctx.db, aliceId, 'Caffeine', 'Caffeine blocks adenosine. Focus follows.')
    const movedSpan = await createSpan(ctx.db, aliceId, moved, 0, 26)
    await ctx.db.update(argumentTable).set({ text: 'Focus follows. Caffeine blocks adenosine.' }).where(eq(argumentTable.id, moved))
    expect((await post(`/api/arguments/${moved}/structure`, ALICE)).status).toBe(200)
    const [followed] = await listSpans(ctx.db, aliceId, moved)
    expect(followed).toMatchObject({ id: movedSpan, start: 15, end: 41, quote: 'Caffeine blocks adenosine.', status: 'found' })

    const changed = await createArgument(ctx.db, aliceId, 'Caffeine', 'Caffeine blocks adenosine. Focus follows.')
    await createSpan(ctx.db, aliceId, changed, 0, 26)
    await ctx.db.update(argumentTable).set({ text: 'Caffeine blocks receptors. Focus follows.' }).where(eq(argumentTable.id, changed))
    expect((await post(`/api/arguments/${changed}/structure`, ALICE)).status).toBe(200)
    const [lost] = await listSpans(ctx.db, aliceId, changed)
    expect(lost).toMatchObject({ start: 0, end: 26, quote: 'Caffeine blocks adenosine.', status: 'lost' })
  })

  it('stores nothing when re-finding the spans fails: the claim tree and the span offsets roll back together (A3)', async () => {
    const moved = await createArgument(ctx.db, aliceId, 'Caffeine', 'Caffeine blocks adenosine. Focus follows.')
    const movedSpan = await createSpan(ctx.db, aliceId, moved, 0, 26)
    await ctx.db.update(argumentTable).set({ text: 'Focus follows. Caffeine blocks adenosine.' }).where(eq(argumentTable.id, moved))
    // A trigger on span updates forces the relocation to fail after the claim tree has been written.
    await ctx.client.exec(`
      CREATE FUNCTION fail_span_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'forced failure'; END $$;
      CREATE TRIGGER fail_span BEFORE UPDATE ON span FOR EACH ROW EXECUTE FUNCTION fail_span_update();`)
    try {
      expect((await post(`/api/arguments/${moved}/structure`, ALICE)).status).toBe(502)
    } finally {
      await ctx.client.exec('DROP TRIGGER fail_span ON span; DROP FUNCTION fail_span_update();')
    }
    const claims = await ctx.db.select({ id: claim.id }).from(claim).where(eq(claim.argumentId, moved))
    expect(claims).toHaveLength(0)
    const [kept] = await listSpans(ctx.db, aliceId, moved)
    expect(kept).toMatchObject({ id: movedSpan, start: 0, end: 26, status: 'found' })
  })

  it('a second user gets 404 for an argument they do not hold, and no model call is made', async () => {
    const before = model.doGenerateCalls.length
    const res = await post(`/api/arguments/${argumentId}/structure`, BOB)
    expect(res.status).toBe(404)
    expect(model.doGenerateCalls.length).toBe(before)
  })

  it('answers 404 for an unknown or malformed argument id', async () => {
    expect((await post('/api/arguments/999999/structure', ALICE)).status).toBe(404)
    expect((await post('/api/arguments/abc/structure', ALICE)).status).toBe(404)
    expect((await post('/api/arguments/1e2/structure', ALICE)).status).toBe(404)
  })

  it('bob can structure his own argument', async () => {
    const res = await post(`/api/arguments/${bobArgumentId}/structure`, BOB)
    expect(res.status).toBe(200)
  })
})

describe('POST /api/claims/:id/reading', () => {
  it('runs find reading for the claim with its sub-claims, stores the run and candidates, and answers with the reading', async () => {
    const before = model.doGenerateCalls.length
    const res = await post(`/api/claims/${claimId}/reading`, ALICE)
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      runId: number
      queries: string[]
      candidates: Array<{ id: string; openalexId: string }>
      selected: Array<{ item: { id: string }; why: string }>
      fallbackSearches: string[]
    }
    expect(body.queries).toEqual(['caffeine attention'])
    expect(body.candidates.map((c) => [c.id, c.openalexId])).toEqual([['k1', 'W2741809807']])
    expect(body.selected.map((s) => [s.item.id, s.why])).toEqual([['k1', 'reports the effect']])
    expect(body.fallbackSearches).toEqual([])

    const plan = model.doGenerateCalls.slice(before)[0]
    expect(JSON.stringify(plan.prompt)).toContain('Caffeine blocks adenosine receptors.')

    const [storedRun] = await ctx.db.select().from(run).where(eq(run.id, body.runId))
    expect(storedRun).toMatchObject({ planModel: 'fake:model', selectEffort: 'medium', queriesJson: ['caffeine attention'] })
    const rows = await ctx.db.select({ key: runCandidate.candidateKey, selected: runCandidate.selected }).from(runCandidate).where(eq(runCandidate.runId, body.runId))
    expect(rows).toEqual([{ key: 'k1', selected: true }])
  })

  it('stores the sub-claim texts it sent as context, so the run keeps what was sent after the claim changes', async () => {
    const res = await post(`/api/claims/${claimId}/reading`, ALICE)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { runId: number }
    await updateClaimText(ctx.db, aliceId, claimId, 'Caffeine improves focus (revised).')

    const [stored] = await ctx.db.select({ subClaimsJson: run.subClaimsJson }).from(run).where(eq(run.id, body.runId))
    expect(stored.subClaimsJson).toEqual(['Caffeine blocks adenosine receptors.'])
  })

  it('AC6: gives each selected item the texts of the other claims whose runs surfaced the same work', async () => {
    const other = await storeClaimTree(ctx.db, aliceId, argumentId, [
      { id: 'o', text: 'Caffeine helps studying.', evidence: 'none', note: '', recency: 'either', sub_claims: [] },
    ])
    await storeReading(ctx.db, aliceId, other.get('o')!, {
      queries: ['study caffeine'],
      candidates: [{ ...recorded2, id: 'k1' }],
      selected: [],
      fallbackSearches: [],
    }, { planModel: 'fake:model', planEffort: 'low', selectModel: 'fake:model', selectEffort: 'medium' })

    const res = await post(`/api/claims/${claimId}/reading`, ALICE)
    const body = (await res.json()) as { selected: Array<{ item: { openalexId: string }; alsoSurfacedFor: string[] }> }
    expect(body.selected.map((s) => [s.item.openalexId, s.alsoSurfacedFor])).toEqual([['W2741809807', ['Caffeine helps studying.']]])
  })

  it('a second user gets 404 for a claim they do not hold, and no model call is made', async () => {
    const before = model.doGenerateCalls.length
    expect((await post(`/api/claims/${claimId}/reading`, BOB)).status).toBe(404)
    expect(model.doGenerateCalls.length).toBe(before)
  })
})

describe('pipeline routes: failures', () => {
  it('answers 502 with a fixed message when the model fails, and stores nothing', async () => {
    const failing = await startApp(servicesFor(stageModel({ fail: 'provider said secret-detail' })))
    try {
      // A fresh argument with no claims: a bypass is allowed, and its text has no cached reply, so the model is called and fails.
      const fresh = await createArgument(ctx.db, aliceId, 'Coffee', 'Coffee failure route test argument.')
      const before = await ctx.db.select({ id: claim.id }).from(claim).where(eq(claim.argumentId, fresh))
      const res = await fetch(`${failing.base}/api/arguments/${fresh}/structure?bypassCache=true`, {
        method: 'POST',
        headers: { Cookie: sessionCookie(ALICE) },
      })
      const text = await res.text()
      expect(res.status).toBe(502)
      expect(JSON.parse(text)).toEqual({ error: 'the structure stage failed', requestId: res.headers.get('x-request-id') })
      expect(text).not.toContain('secret-detail')
      const after = await ctx.db.select({ id: claim.id }).from(claim).where(eq(claim.argumentId, fresh))
      expect(after.length).toBe(before.length)
    } finally {
      await new Promise<void>((resolve) => failing.server.close(() => resolve()))
    }
  })

  it('answers 502 when OpenAlex fails during find reading, and stores no run', async () => {
    const failing = await startApp(
      servicesFor(stageModel(), async () => {
        throw new OpenAlexError('status', 'OpenAlex returned HTTP 503', 503)
      }),
    )
    try {
      const before = await ctx.db.select({ id: run.id }).from(run).where(eq(run.claimId, claimId))
      const res = await fetch(`${failing.base}/api/claims/${claimId}/reading`, {
        method: 'POST',
        headers: { Cookie: sessionCookie(ALICE) },
      })
      expect(res.status).toBe(502)
      expect(await res.json()).toEqual({ error: 'the reading stage failed', requestId: res.headers.get('x-request-id') })
      const after = await ctx.db.select({ id: run.id }).from(run).where(eq(run.claimId, claimId))
      expect(after.length).toBe(before.length)
    } finally {
      await new Promise<void>((resolve) => failing.server.close(() => resolve()))
    }
  })
})

// A non-JSON line is kept as { raw } so a test can see what was written.
function parseOrRaw(line: string): Record<string, unknown> {
  try {
    return JSON.parse(line) as Record<string, unknown>
  } catch {
    return { raw: line }
  }
}

describe('pipeline routes: logged failures', () => {
  it('logs a failing model call with the provider, model, stage, status and provider code and message, and never the key', async () => {
    const KEY = 'ANTHROPIC-PLANTED-KEY-000'
    const lines: Array<Record<string, unknown>> = []
    const previousEnv = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    for (const method of ['log', 'warn', 'error'] as const) {
      vi.spyOn(console, method).mockImplementation((line: unknown) => {
        lines.push(parseOrRaw(String(line)))
      })
    }
    setKnownSecrets([KEY])
    // A 400 is not retried, so the one call fails at once. The provider's text repeats the configured key.
    const rejected = new APICallError({
      message: 'Bad Request',
      url: 'https://api.example.test/v1/messages',
      requestBodyValues: {},
      statusCode: 400,
      isRetryable: false,
      responseBody: JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: `key ${KEY} is not allowed` } }),
    })
    const failing = await startApp(servicesFor(stageModel({ fail: rejected })))
    try {
      const fresh = await createArgument(ctx.db, aliceId, 'Coffee', 'Coffee model failure logging argument.')
      const res = await fetch(`${failing.base}/api/arguments/${fresh}/structure?bypassCache=true`, {
        method: 'POST',
        headers: { Cookie: sessionCookie(ALICE), 'X-Request-Id': 'model-400' },
      })
      expect(res.status).toBe(502)
      const modelLines = lines.filter((line) => line.msg === 'model call failed')
      expect(modelLines).toHaveLength(1)
      expect(modelLines[0]).toMatchObject({
        service: 'model',
        provider: 'fake',
        model: 'fake:model',
        stage: 'structure',
        status: 400,
        providerCode: 'invalid_request_error',
        providerMessage: 'key [redacted] is not allowed',
        requestId: 'model-400',
      })
      expect(JSON.stringify(lines)).not.toContain(KEY)
    } finally {
      setKnownSecrets([])
      process.env.NODE_ENV = previousEnv
      vi.restoreAllMocks()
      await new Promise<void>((resolve) => failing.server.close(() => resolve()))
    }
  })

  it('answers a failed reading with OpenAlex\'s service message and the request ID, and the log lines carry the same message', async () => {
    const lines: Array<Record<string, unknown>> = []
    const previousEnv = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    for (const method of ['log', 'warn', 'error'] as const) {
      vi.spyOn(console, method).mockImplementation((line: unknown) => {
        lines.push(parseOrRaw(String(line)))
      })
    }
    const failing = await startApp(
      servicesFor(stageModel(), async (_url, query) => {
        if (query.some(([name]) => name === 'search')) {
          throw new OpenAlexError('status', 'OpenAlex returned HTTP 503', 503, { serviceMessage: 'The service is busy.' })
        }
        return { results: [] }
      }),
    )
    try {
      const res = await fetch(`${failing.base}/api/claims/${claimId}/reading`, {
        method: 'POST',
        headers: { Cookie: sessionCookie(ALICE), 'X-Request-Id': 'reading-body' },
      })
      const text = await res.text()
      expect(JSON.parse(text)).toEqual({
        error: 'the reading stage failed',
        serviceMessage: 'The service is busy.',
        requestId: 'reading-body',
      })
      const routeLine = lines.find((line) => line.msg === 'reading stage failed')
      expect(routeLine?.requestId).toBe(res.headers.get('x-request-id'))
      const openAlexLine = lines.find((line) => line.msg === 'OpenAlex call failed')
      expect(openAlexLine).toMatchObject({ serviceMessage: 'The service is busy.' })
    } finally {
      process.env.NODE_ENV = previousEnv
      vi.restoreAllMocks()
      await new Promise<void>((resolve) => failing.server.close(() => resolve()))
    }
  })

  it('logs one OpenAlex failure line with the operation, status, service message and the request ID', async () => {
    const lines: Array<Record<string, unknown>> = []
    const previousEnv = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    for (const method of ['log', 'warn', 'error'] as const) {
      vi.spyOn(console, method).mockImplementation((line: unknown) => {
        lines.push(parseOrRaw(String(line)))
      })
    }
    // Only the keyword search fails, so the reading stage fails on one OpenAlex call.
    const failing = await startApp(
      servicesFor(stageModel(), async (_url, query) => {
        if (query.some(([name]) => name === 'search')) {
          throw new OpenAlexError('status', 'OpenAlex returned HTTP 503', 503, { serviceMessage: 'The service is busy.' })
        }
        return { results: [] }
      }),
    )
    try {
      const res = await fetch(`${failing.base}/api/claims/${claimId}/reading`, {
        method: 'POST',
        headers: { Cookie: sessionCookie(ALICE), 'X-Request-Id': 'reading-503' },
      })
      expect(res.status).toBe(502)
      expect(res.headers.get('x-request-id')).toBe('reading-503')
      const failures = lines.filter((line) => line.msg === 'OpenAlex call failed')
      expect(failures).toHaveLength(1)
      expect(failures[0]).toMatchObject({ service: 'openalex', operation: 'keyword', status: 503, serviceMessage: 'The service is busy.', requestId: 'reading-503' })
    } finally {
      process.env.NODE_ENV = previousEnv
      vi.restoreAllMocks()
      await new Promise<void>((resolve) => failing.server.close(() => resolve()))
    }
  })
})

describe('AC8: a run uses the owner\'s saved model and effort for each stage', () => {
  it("uses Alice's saved plan choice for her run, and does not apply it to Bob", async () => {
    const requested: string[] = []
    const provider = {
      specificationVersion: 'v4' as const,
      languageModel: (id: string) => {
        requested.push(id)
        return stageModel()
      },
    } as never
    const started = await startApp({
      config: pipelineConfig,
      registry: createProviderRegistry({ fake: provider, anthropic: provider }),
      search: createPipelineSearch(openAlexRecording(), openAlexConfig({})),
    })
    try {
      const saved = await fetch(`${started.base}/api/settings/plan`, {
        method: 'PUT',
        headers: { Cookie: sessionCookie(ALICE), 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'anthropic:claude-opus-5-5', effort: 'high' }),
      })
      expect(saved.status).toBe(200)

      requested.length = 0
      const reading = await fetch(`${started.base}/api/claims/${claimId}/reading`, {
        method: 'POST',
        headers: { Cookie: sessionCookie(ALICE) },
      })
      expect(reading.status).toBe(200)
      const { runId } = (await reading.json()) as { runId: number }
      expect(requested).toContain('claude-opus-5-5')
      // The select stage's reply is cached from the earlier run, so only the plan stage calls a model.
      expect(requested).toEqual(['claude-opus-5-5'])
      const [stored] = await ctx.db.select({ planModel: run.planModel, planEffort: run.planEffort }).from(run).where(eq(run.id, runId))
      expect(stored).toEqual({ planModel: 'anthropic:claude-opus-5-5', planEffort: 'high' })

      // A bypass makes both stages call their models: plan with the saved model, select with the env default.
      requested.length = 0
      const fresh = await fetch(`${started.base}/api/claims/${claimId}/reading?bypassCache=true`, {
        method: 'POST',
        headers: { Cookie: sessionCookie(ALICE) },
      })
      expect(fresh.status).toBe(200)
      expect(requested).toEqual(['claude-opus-5-5', 'model'])

      requested.length = 0
      // Bob's argument needs a fresh text: his earlier tree would make a bypass a 409, and a cached text makes no call.
      requested.length = 0
      const bobFresh = await createArgument(ctx.db, bobId, 'Tea', 'Tea is calming, a model check for Bob.')
      const bobStructure = await fetch(`${started.base}/api/arguments/${bobFresh}/structure`, {
        method: 'POST',
        headers: { Cookie: sessionCookie(BOB) },
      })
      expect(bobStructure.status).toBe(200)
      expect(requested).not.toContain('claude-opus-5-5')
      expect(requested.every((id) => id === 'model')).toBe(true)
    } finally {
      await new Promise<void>((resolve) => started.server.close(() => resolve()))
    }
  })
})

describe('pipeline routes: a failure never logs the text it carries', () => {
  it('a route failure whose message holds the claim text logs no line with that text, and the body lacks it', async () => {
    const CLAIM_TEXT = 'PLANTED-CLAIM-TEXT-QRS'
    // A Postgres-style error: its message quotes the value that failed to store.
    const pgLike = Object.assign(new Error(`invalid input syntax for type integer: "${CLAIM_TEXT}"`), { code: '22P02' })
    const lines: string[] = []
    const previousEnv = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    for (const method of ['log', 'warn', 'error'] as const) {
      vi.spyOn(console, method).mockImplementation((line: unknown) => {
        lines.push(String(line))
      })
    }
    const failing = await startApp(servicesFor(stageModel({ fail: pgLike })))
    try {
      const fresh = await createArgument(ctx.db, aliceId, 'Coffee', 'Coffee failure text argument.')
      const res = await fetch(`${failing.base}/api/arguments/${fresh}/structure?bypassCache=true`, {
        method: 'POST',
        headers: { Cookie: sessionCookie(ALICE) },
      })
      const text = await res.text()
      expect(res.status).toBe(502)
      expect(text).not.toContain(CLAIM_TEXT)
      expect(lines.length).toBeGreaterThan(0)
      expect(lines.join('\n')).not.toContain(CLAIM_TEXT)
    } finally {
      process.env.NODE_ENV = previousEnv
      vi.restoreAllMocks()
      await new Promise<void>((resolve) => failing.server.close(() => resolve()))
    }
  })
})

describe('pipeline routes: an uppercased provider key is redacted', () => {
  it('a model error whose body carries an uppercased sk-ant key logs it redacted', async () => {
    const KEY = 'sk-ant-api03-PLANTEDUPPER-000'
    const lines: Array<Record<string, unknown>> = []
    const previousEnv = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    for (const method of ['log', 'warn', 'error'] as const) {
      vi.spyOn(console, method).mockImplementation((line: unknown) => {
        lines.push(parseOrRaw(String(line)))
      })
    }
    const rejected = new APICallError({
      message: 'Unauthorized',
      url: 'https://api.example.test/v1/messages',
      requestBodyValues: {},
      statusCode: 401,
      isRetryable: false,
      responseBody: JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: `invalid key ${KEY.toUpperCase()}` } }),
    })
    const failing = await startApp(servicesFor(stageModel({ fail: rejected })))
    try {
      const fresh = await createArgument(ctx.db, aliceId, 'Coffee', 'Coffee uppercase key argument.')
      await fetch(`${failing.base}/api/arguments/${fresh}/structure?bypassCache=true`, {
        method: 'POST',
        headers: { Cookie: sessionCookie(ALICE) },
      })
      expect(lines.some((line) => line.msg === 'model call failed')).toBe(true)
      expect(JSON.stringify(lines)).not.toContain('PLANTEDUPPER')
    } finally {
      process.env.NODE_ENV = previousEnv
      vi.restoreAllMocks()
      await new Promise<void>((resolve) => failing.server.close(() => resolve()))
    }
  })
})

describe('GET /api/claims/:id/reading/progress (#91)', () => {
  it('keeps reporting the second run while the first of two overlapping runs for one claim finishes', async () => {
    // Each run makes two searches: its keyword search, then its claim search. Calls 0-1 are run A, 2-3 run B.
    const reached = [0, 1, 2, 3].map(() => deferredVoid())
    const gate = [0, 1, 2, 3].map(() => deferredVoid())
    let calls = 0
    const twoRecords = [recorded2, { ...recorded2, title: 'Caffeine and sleep', openalexId: 'W9' }]
    const gated = await startApp({
      ...servicesFor(model),
      search: async () => {
        const n = calls++
        reached[n].resolve()
        await gate[n].promise
        return twoRecords
      },
    })
    try {
      const headers = { Cookie: sessionCookie(ALICE) }
      const progressUrl = `${gated.base}/api/claims/${claimId}/reading/progress`
      const first = fetch(`${gated.base}/api/claims/${claimId}/reading`, { method: 'POST', headers })
      await reached[0].promise
      gate[0].resolve()
      await reached[1].promise
      const second = fetch(`${gated.base}/api/claims/${claimId}/reading`, { method: 'POST', headers })
      await reached[2].promise

      gate[1].resolve()
      expect((await first).status).toBe(200)
      const midway = await fetch(progressUrl, { headers })
      expect(await midway.json()).toEqual({ stage: 'searching' })

      gate[2].resolve()
      gate[3].resolve()
      expect((await second).status).toBe(200)
      const done = await fetch(progressUrl, { headers })
      expect(await done.json()).toEqual({ stage: null })
    } finally {
      gate.forEach((g) => g.resolve())
      await new Promise<void>((resolve) => gated.server.close(() => resolve()))
    }
  })

  it('answers the stage a running reading is in, and null once the run has finished', async () => {
    let reachedSearch!: () => void
    const searchReached = new Promise<void>((resolve) => (reachedSearch = resolve))
    let release!: () => void
    const released = new Promise<void>((resolve) => (release = resolve))
    const gated = await startApp({
      ...servicesFor(model),
      search: async () => {
        reachedSearch()
        await released
        return []
      },
    })
    try {
      const running = fetch(`${gated.base}/api/claims/${claimId}/reading`, { method: 'POST', headers: { Cookie: sessionCookie(ALICE) } })
      await searchReached
      const during = await fetch(`${gated.base}/api/claims/${claimId}/reading/progress`, { headers: { Cookie: sessionCookie(ALICE) } })
      expect(during.status).toBe(200)
      expect(await during.json()).toEqual({ stage: 'searching' })

      release()
      expect((await running).status).toBe(200)
      const after = await fetch(`${gated.base}/api/claims/${claimId}/reading/progress`, { headers: { Cookie: sessionCookie(ALICE) } })
      expect(await after.json()).toEqual({ stage: null })
    } finally {
      release()
      await new Promise<void>((resolve) => gated.server.close(() => resolve()))
    }
  })

  it('answers 404 for a claim the caller does not hold, and for a malformed id', async () => {
    const other = await fetch(`${base}/api/claims/${claimId}/reading/progress`, { headers: { Cookie: sessionCookie(BOB) } })
    expect(other.status).toBe(404)
    const malformed = await fetch(`${base}/api/claims/1e2/reading/progress`, { headers: { Cookie: sessionCookie(ALICE) } })
    expect(malformed.status).toBe(404)
  })
})
