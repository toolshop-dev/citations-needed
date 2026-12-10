import { mkdtempSync, writeFileSync } from 'node:fs'
import { emailOf, fakeSession, sessionCookie } from './support/session.ts'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.ts'
import { createArgument } from '../src/data/argument.ts'
import { createBookmark } from '../src/data/bookmark.ts'
import { storeClaimTree } from '../src/data/claim.ts'
import { createRun } from '../src/data/run.ts'
import { upsertWork } from '../src/data/work.ts'
import { createSpan, listSpans } from '../src/data/span.ts'
import { bookmark, spanLink } from '../src/db/schema.ts'
import { eq } from 'drizzle-orm'
import { createUser } from '../src/data/users.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

const ALICE = { name: 'alice', password: 'alice-test-password' }
const BOB = { name: 'bob', password: 'bob-test-password' }

const webDistDir = mkdtempSync(path.join(tmpdir(), 'cn-web-'))
writeFileSync(path.join(webDistDir, 'index.html'), 'fixture')

const TEXT = 'Coffee is healthy. Cohorts agree on this.'

let ctx: TestDb
let server: Server
let base: string
let argumentId: number
let claimA: number
let claimB: number
let bookmarkId: number
let bobClaim: number
let aliceId: number
let bobId: number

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
  aliceId = await createUser(ctx.db, emailOf(ALICE.name))
  bobId = await createUser(ctx.db, emailOf(BOB.name))

  argumentId = await createArgument(ctx.db, aliceId, 'Coffee', TEXT)
  const tree = await storeClaimTree(ctx.db, aliceId, argumentId, [
    { id: 'a', parent_id: null, text: 'Coffee is healthy.', evidence: 'source', note: '', recency: 'either' },
    { id: 'b', parent_id: null, text: 'Coffee helps health.', evidence: 'source', note: '', recency: 'either' },
  ])
  claimA = tree.get('a')!
  claimB = tree.get('b')!
  const work = await upsertWork(ctx.db, aliceId, 'W1', '10.1000/w1', 'A cohort study')
  const run = await createRun(ctx.db, aliceId, claimA, ['q'])
  bookmarkId = await createBookmark(ctx.db, aliceId, run, work, { title: 'A cohort study', claim: 'Coffee is healthy.' })

  const bobArgument = await createArgument(ctx.db, bobId, 'Tea', 'Tea is calming.')
  bobClaim = (await storeClaimTree(ctx.db, bobId, bobArgument, [
    { id: 'x', parent_id: null, text: 'Tea is calming.', evidence: 'source', note: '', recency: 'either' },
  ])).get('x')!

  const app = createApp({ session: fakeSession(),
    secureCookie: false,
    appOrigin: 'http://127.0.0.1', webDistDir, ping: async () => {}, db: ctx.db })
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
}, 60_000)

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  await ctx.client.close()
})

describe('criterion 1 and 2: POST /api/arguments/:id/spans', () => {
  it('rejects a request without credentials', async () => {
    expect((await send('POST', `/api/arguments/${argumentId}/spans`, { start: 0, end: 18 })).status).toBe(401)
  })

  it('creates the span with 201 and the id, and the same range again returns the same id', async () => {
    const first = await send('POST', `/api/arguments/${argumentId}/spans`, { start: 0, end: 18 }, ALICE)
    expect(first.status).toBe(201)
    const { id } = (await first.json()) as { id: number }
    const again = await send('POST', `/api/arguments/${argumentId}/spans`, { start: 0, end: 18 }, ALICE)
    expect(((await again.json()) as { id: number }).id).toBe(id)
    expect(await listSpans(ctx.db, aliceId, argumentId)).toHaveLength(1)
  })

  it('answers 400 for a range outside the text, a non-number, or a body that is not JSON, and stores nothing', async () => {
    expect((await send('POST', `/api/arguments/${argumentId}/spans`, { start: 5, end: 2 }, ALICE)).status).toBe(400)
    expect((await send('POST', `/api/arguments/${argumentId}/spans`, { start: 0, end: 9999 }, ALICE)).status).toBe(400)
    expect((await send('POST', `/api/arguments/${argumentId}/spans`, { start: '0', end: 4 }, ALICE)).status).toBe(400)
    expect((await send('POST', `/api/arguments/${argumentId}/spans`, '{not json', ALICE)).status).toBe(400)
  })

  it("answers 404 for another owner's argument and for a malformed id", async () => {
    expect((await send('POST', `/api/arguments/${argumentId}/spans`, { start: 0, end: 18 }, BOB)).status).toBe(404)
    expect((await send('POST', '/api/arguments/1e2/spans', { start: 0, end: 18 }, ALICE)).status).toBe(404)
  })
})

describe('criterion 8: POST /api/spans/:id/links', () => {
  it('links the span to an owned claim and an owned bookmark with 204, and shows both on the argument', async () => {
    const spanId = (await listSpans(ctx.db, aliceId, argumentId))[0]?.id
    expect(spanId).toBeDefined()
    expect((await send('POST', `/api/spans/${spanId}/links`, { claimId: claimA }, ALICE)).status).toBe(204)
    expect((await send('POST', `/api/spans/${spanId}/links`, { claimId: claimB }, ALICE)).status).toBe(204)
    expect((await send('POST', `/api/spans/${spanId}/links`, { bookmarkId }, ALICE)).status).toBe(204)

    const res = await get(`/api/arguments/${argumentId}`, ALICE)
    const body = (await res.json()) as {
      spans: Array<{ id: number; quote: string; status: string; claims: Array<{ id: number }>; bookmarks: Array<{ id: number; title: string }> }>
    }
    expect(body.spans).toHaveLength(1)
    expect(body.spans[0]).toMatchObject({ id: spanId, quote: 'Coffee is healthy.', status: 'found' })
    expect(body.spans[0].claims.map((c) => c.id).sort()).toEqual([claimA, claimB].sort())
    expect(body.spans[0].bookmarks).toEqual([{ id: bookmarkId, title: 'A cohort study' }])
  })

  it('answers 400 unless exactly one of claimId and bookmarkId is a whole number, and 404 for another owner\'s claim', async () => {
    const spanId = (await listSpans(ctx.db, aliceId, argumentId))[0].id
    expect((await send('POST', `/api/spans/${spanId}/links`, {}, ALICE)).status).toBe(400)
    expect((await send('POST', `/api/spans/${spanId}/links`, { claimId: claimA, bookmarkId }, ALICE)).status).toBe(400)
    expect((await send('POST', `/api/spans/${spanId}/links`, { claimId: '4' }, ALICE)).status).toBe(400)
    expect((await send('POST', `/api/spans/${spanId}/links`, { claimId: bobClaim }, ALICE)).status).toBe(404)
    expect((await send('POST', `/api/spans/${spanId}/links`, { claimId: claimA }, BOB)).status).toBe(404)
  })

  it('rejects a request without credentials', async () => {
    expect((await send('POST', '/api/spans/1/links', { claimId: claimA })).status).toBe(401)
  })
})

describe("criterion 8: a user only sees spans in their own arguments", () => {
  it("answers 404 for another owner's argument and lists no spans for Bob", async () => {
    expect((await get(`/api/arguments/${argumentId}`, BOB)).status).toBe(404)
    expect(await listSpans(ctx.db, bobId, argumentId)).toEqual([])
  })
})

describe('criterion A6: GET /api/bookmarks/:id carries its argument and its passages', () => {
  it('returns the argument id and the spans linked to the bookmark, with quote and status', async () => {
    const span = await createSpan(ctx.db, aliceId, argumentId, 19, TEXT.length)
    await send('POST', `/api/spans/${span}/links`, { bookmarkId }, ALICE)
    const res = await get(`/api/bookmarks/${bookmarkId}`, ALICE)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { argumentId: number | null; passages: Array<Record<string, unknown>> }
    expect(body.argumentId).toBe(argumentId)
    expect(body.passages).toContainEqual({ id: span, start: 19, end: TEXT.length, quote: 'Cohorts agree on this.', status: 'found' })
  })

  it('returns argumentId null for a bookmark whose run is gone', async () => {
    const work = await upsertWork(ctx.db, aliceId, 'W7', '10.1000/w7', 'Another study')
    const run = await createRun(ctx.db, aliceId, claimA, ['q'])
    const orphan = await createBookmark(ctx.db, aliceId, run, work, { title: 'Another study' })
    await ctx.db.update(bookmark).set({ runId: null }).where(eq(bookmark.id, orphan))
    const body = (await (await get(`/api/bookmarks/${orphan}`, ALICE)).json()) as { argumentId: number | null }
    expect(body.argumentId).toBeNull()
  })

  it("leaves out another owner's span linked to the bookmark, and hides another owner's bookmark", async () => {
    const bobArgument = await createArgument(ctx.db, bobId, 'Tea', 'Tea is calming.')
    const bobSpan = await createSpan(ctx.db, bobId, bobArgument, 0, 3)
    await ctx.db.insert(spanLink).values({ ownerId: bobId, spanId: bobSpan, bookmarkId })
    const body = (await (await get(`/api/bookmarks/${bookmarkId}`, ALICE)).json()) as { passages: Array<{ id: number }> }
    expect(body.passages.map((p) => p.id)).not.toContain(bobSpan)
    expect((await get(`/api/bookmarks/${bookmarkId}`, BOB)).status).toBe(404)
  })
})

describe('criterion A7: a link cannot reach across owners', () => {
  it("answers 404 when the span is another owner's, whichever side holds the claim", async () => {
    const bobArgument = await createArgument(ctx.db, bobId, 'Tea', 'Tea is calming.')
    const bobSpan = await createSpan(ctx.db, bobId, bobArgument, 0, 3)
    const aliceSpan = (await listSpans(ctx.db, aliceId, argumentId))[0].id
    expect((await send('POST', `/api/spans/${bobSpan}/links`, { claimId: claimA }, ALICE)).status).toBe(404)
    expect((await send('POST', `/api/spans/${aliceSpan}/links`, { claimId: bobClaim }, BOB)).status).toBe(404)
    expect((await send('POST', `/api/spans/${bobSpan}/links`, { bookmarkId }, ALICE)).status).toBe(404)
  })
})
