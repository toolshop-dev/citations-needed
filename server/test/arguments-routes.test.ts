import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.ts'
import { createArgument } from '../src/data/argument.ts'
import { storeClaimTree } from '../src/data/claim.ts'
import { storeReading } from '../src/data/candidate.ts'
import type { Candidate, Work } from '../src/pipeline/find-reading.ts'
import { createUser } from '../src/data/users.ts'
import { work as workTable } from '../src/db/schema.ts'
import { and, eq } from 'drizzle-orm'
import { createTestDb, type TestDb } from './support/pglite.ts'

const ALICE = { name: 'alice', password: 'alice-test-password' }
const BOB = { name: 'bob', password: 'bob-test-password' }
const basic = (u: { name: string; password: string }) =>
  'Basic ' + Buffer.from(`${u.name}:${u.password}`).toString('base64')

const webDistDir = mkdtempSync(path.join(tmpdir(), 'cn-web-'))
writeFileSync(path.join(webDistDir, 'index.html'), 'fixture')

const MODELS = { planModel: 'fake:plan', planEffort: 'low', selectModel: 'fake:select', selectEffort: 'medium' }

function work(openalexId: string, title: string, overrides: Partial<Work> = {}): Work {
  return {
    type: 'article',
    title,
    authors: 'A. Rivera, K. Osei',
    year: '2024',
    venue: 'Journal of Trials',
    citations: 12,
    abstract: 'An abstract of the study.',
    url: `https://example.org/${openalexId}`,
    doi: `10.1000/${openalexId}`,
    accessLabel: 'Open access',
    openalexId,
    ...overrides,
  }
}

function candidate(id: string, openalexId: string, title: string): Candidate {
  return { ...work(openalexId, title), id }
}

let ctx: TestDb
let server: Server
let base: string
let alice: number
let bob: number
let argumentId: number
let claimId: number
let claimIdWithReading: number
let runId: number
let otherRunId: number
let bobRunId: number
let bobClaimId: number

async function get(pathname: string, user?: { name: string; password: string }) {
  return fetch(`${base}${pathname}`, { headers: user ? { Authorization: basic(user) } : {} })
}

async function send(method: string, pathname: string, body?: unknown, user?: { name: string; password: string }) {
  const headers: Record<string, string> = {}
  if (user) headers.Authorization = basic(user)
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  return fetch(`${base}${pathname}`, {
    method,
    headers,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
}

beforeAll(async () => {
  ctx = await createTestDb()
  alice = await createUser(ctx.db, ALICE.name, ALICE.password)
  bob = await createUser(ctx.db, BOB.name, BOB.password)

  // Alice: two arguments, the first with three claims (two flagged) and a bookmarked reading.
  argumentId = await createArgument(ctx.db, alice, 'Coffee improves focus', 'Coffee improves focus.\nCaffeine blocks adenosine.')
  const tree = await storeClaimTree(ctx.db, alice, argumentId, [
    { id: 'p', parent_id: null, text: 'Coffee improves focus.', evidence: 'source', note: 'needs a trial', recency: 'recent' },
    { id: 'c', parent_id: 'p', text: 'Caffeine blocks adenosine.', evidence: 'statistic', note: '', recency: 'either' },
    { id: 'h', parent_id: null, text: 'Coffee is a drink.', evidence: 'none', note: '', recency: 'foundational' },
  ])
  claimId = tree.get('p')!
  claimIdWithReading = tree.get('c')!

  const reading = {
    queries: ['caffeine attention'],
    candidates: [candidate('k1', 'W1', 'Caffeine and attention')],
    selected: [{ item: candidate('k1', 'W1', 'Caffeine and attention'), why: 'reports the effect' }],
    fallbackSearches: ['coffee focus trial'],
  }
  runId = await storeReading(ctx.db, alice, claimIdWithReading, reading, MODELS)
  otherRunId = await storeReading(ctx.db, alice, claimIdWithReading, {
    ...reading,
    queries: ['caffeine focus review'],
    candidates: [candidate('k1', 'W2', 'Caffeine focus review'), candidate('k2', 'W3', 'Second study')],
    selected: [{ item: candidate('k2', 'W3', 'Second study'), why: 'newer' }],
  }, MODELS)

  // Bob's argument and reading, which Alice must not reach.
  const bobArgument = await createArgument(ctx.db, bob, 'Tea is calming', 'Tea is calming.')
  bobClaimId = (await storeClaimTree(ctx.db, bob, bobArgument, [
    { id: 'b', parent_id: null, text: 'Tea is calming.', evidence: 'source', note: '', recency: 'either' },
  ])).get('b')!
  bobRunId = await storeReading(ctx.db, bob, bobClaimId, {
    queries: ['tea calm'],
    candidates: [candidate('k1', 'W1', 'Caffeine and attention')],
    selected: [],
    fallbackSearches: [],
  }, MODELS)

  const app = createApp({
    users: [ALICE, BOB],
    webDistDir,
    ping: async () => {},
    db: ctx.db,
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

describe('criterion 1: GET /api/arguments', () => {
  it('rejects a request without credentials', async () => {
    expect((await get('/api/arguments')).status).toBe(401)
  })

  it("lists only the owner's arguments, most recently changed first, with counts", async () => {
    // Bob's argument is newer than Alice's, but it must not appear for Alice.
    const newer = await createArgument(ctx.db, alice, 'Later argument', 'Later argument.')
    await new Promise((r) => setTimeout(r, 5))
    await storeClaimTree(ctx.db, alice, argumentId, [
      { id: 'n', parent_id: null, text: 'A new claim.', evidence: 'logic_gap', note: '', recency: 'either' },
    ])

    const res = await get('/api/arguments', ALICE)
    expect(res.status).toBe(200)
    const rows = (await res.json()) as Array<Record<string, unknown>>
    expect(rows.map((r) => r.id)).toEqual([argumentId, newer])
    expect(rows[0]).toMatchObject({
      id: argumentId,
      title: 'Coffee improves focus',
      claimCount: 4,
      flaggedCount: 3,
      bookmarkCount: 0,
    })
    expect(typeof rows[0].updatedAt).toBe('string')
    expect(rows[1]).toMatchObject({ title: 'Later argument', claimCount: 0, flaggedCount: 0 })
  })

  it('counts a bookmark against the argument whose reading it came from', async () => {
    const bookmarked = await send('POST', '/api/bookmarks', { runId, openalexId: 'W1' }, ALICE)
    expect(bookmarked.status).toBe(201)
    const rows = (await (await get('/api/arguments', ALICE)).json()) as Array<{ id: number; bookmarkCount: number }>
    expect(rows.find((r) => r.id === argumentId)?.bookmarkCount).toBe(1)
  })
})

describe('criterion 2: POST /api/arguments', () => {
  it('rejects a request without credentials', async () => {
    expect((await send('POST', '/api/arguments', { text: 'x' })).status).toBe(401)
  })

  it('stores the argument with its first non-blank line as the title and answers 201 with the id', async () => {
    const res = await send('POST', '/api/arguments', { text: '\n\n   Lunch is free  \nEverything else' }, ALICE)
    expect(res.status).toBe(201)
    const { id } = (await res.json()) as { id: number }
    expect(typeof id).toBe('number')
    const detail = (await (await get(`/api/arguments/${id}`, ALICE)).json()) as { title: string; text: string }
    expect(detail.title).toBe('Lunch is free')
    expect(detail.text).toBe('\n\n   Lunch is free  \nEverything else')
  })

  it('truncates a long first line to 120 characters', async () => {
    const res = await send('POST', '/api/arguments', { text: 'x'.repeat(200) }, ALICE)
    const { id } = (await res.json()) as { id: number }
    const detail = (await (await get(`/api/arguments/${id}`, ALICE)).json()) as { title: string }
    expect(detail.title).toHaveLength(120)
  })

  it('answers 400 for blank or missing text, and stores nothing', async () => {
    expect((await send('POST', '/api/arguments', { text: '  \n\t ' }, ALICE)).status).toBe(400)
    expect((await send('POST', '/api/arguments', {}, ALICE)).status).toBe(400)
    expect((await send('POST', '/api/arguments', '{not json', ALICE)).status).toBe(400)
  })
})

describe('criterion 3: GET /api/arguments/:id', () => {
  it('returns the argument and its claims in the flat pipeline shape, with hasReading', async () => {
    const res = await get(`/api/arguments/${argumentId}`, ALICE)
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      id: number
      title: string
      text: string
      claims: Array<Record<string, unknown>>
    }
    expect(body.id).toBe(argumentId)
    expect(body.text).toBe('Coffee improves focus.\nCaffeine blocks adenosine.')
    const byText = Object.fromEntries(body.claims.map((c) => [c.text, c]))
    expect(byText['Coffee improves focus.']).toMatchObject({
      id: String(claimId),
      parent_id: null,
      evidence: 'source',
      note: 'needs a trial',
      recency: 'recent',
      hasReading: false,
    })
    expect(byText['Caffeine blocks adenosine.']).toMatchObject({
      id: String(claimIdWithReading),
      parent_id: String(claimId),
      evidence: 'statistic',
      hasReading: true,
    })
    expect(byText['Coffee is a drink.']).toMatchObject({ evidence: 'none', recency: 'foundational' })
  })

  it("answers 404 to another owner, and 404 for a malformed id", async () => {
    expect((await get(`/api/arguments/${argumentId}`, BOB)).status).toBe(404)
    expect((await get('/api/arguments/1e2', ALICE)).status).toBe(404)
    expect((await get('/api/arguments/999999', ALICE)).status).toBe(404)
  })
})

describe('criterion 4: GET /api/claims/:id/reading', () => {
  it('rejects a request without credentials', async () => {
    expect((await get(`/api/claims/${claimIdWithReading}/reading`)).status).toBe(401)
  })

  it('returns the latest saved run for the claim in the Reading shape', async () => {
    const res = await get(`/api/claims/${claimIdWithReading}/reading`, ALICE)
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      runId: number
      queries: string[]
      candidates: Array<{ id: string; openalexId: string }>
      selected: Array<{ item: { id: string }; why: string }>
      fallbackSearches: string[]
    }
    expect(body.runId).toBe(otherRunId)
    expect(body.queries).toEqual(['caffeine focus review'])
    expect(body.candidates.map((c) => [c.id, c.openalexId])).toEqual([['k1', 'W2'], ['k2', 'W3']])
    expect(body.selected.map((s) => [s.item.id, s.why])).toEqual([['k2', 'newer']])
    expect(body.fallbackSearches).toEqual(['coffee focus trial'])
  })

  it('answers 404 when the claim has no saved run, and to another owner', async () => {
    expect((await get(`/api/claims/${claimId}/reading`, ALICE)).status).toBe(404)
    expect((await get(`/api/claims/${claimIdWithReading}/reading`, BOB)).status).toBe(404)
  })
})

describe('criterion 5: POST /api/bookmarks', () => {
  it('rejects a request without credentials', async () => {
    expect((await send('POST', '/api/bookmarks', { runId, openalexId: 'W1' })).status).toBe(401)
  })

  it('stores a bookmark with a server-built snapshot and answers 201 with the id', async () => {
    const res = await send('POST', '/api/bookmarks', { runId, openalexId: 'W1' }, ALICE)
    expect(res.status).toBe(201)
    const { id } = (await res.json()) as { id: number }
    expect(typeof id).toBe('number')

    const detail = (await (await get(`/api/bookmarks/${id}`, ALICE)).json()) as Record<string, unknown>
    expect(detail).toMatchObject({
      title: 'Caffeine and attention',
      url: 'https://example.org/W1',
      authors: 'A. Rivera, K. Osei',
      year: '2024',
      access: 'Open access',
      abstract: 'An abstract of the study.',
      claimText: 'Caffeine blocks adenosine.',
      argumentTitle: 'Coffee improves focus',
    })
  })

  it('returns the same id when the same run and work are posted again', async () => {
    const first = (await (await send('POST', '/api/bookmarks', { runId, openalexId: 'W1' }, ALICE)).json()) as { id: number }
    const again = await send('POST', '/api/bookmarks', { runId, openalexId: 'W1' }, ALICE)
    expect(again.status).toBe(201)
    expect(((await again.json()) as { id: number }).id).toBe(first.id)
  })

  it('answers 404 for an unknown run, a work the run did not surface, or another owner', async () => {
    expect((await send('POST', '/api/bookmarks', { runId: 999999, openalexId: 'W1' }, ALICE)).status).toBe(404)
    expect((await send('POST', '/api/bookmarks', { runId, openalexId: 'W999' }, ALICE)).status).toBe(404)
    expect((await send('POST', '/api/bookmarks', { runId, openalexId: 'W1' }, BOB)).status).toBe(404)
    expect((await send('POST', '/api/bookmarks', { runId: bobRunId, openalexId: 'W1' }, ALICE)).status).toBe(404)
  })

  it('answers 400 for a malformed body', async () => {
    expect((await send('POST', '/api/bookmarks', { runId: 'x', openalexId: 'W1' }, ALICE)).status).toBe(400)
    expect((await send('POST', '/api/bookmarks', { runId, openalexId: '' }, ALICE)).status).toBe(400)
  })
})

describe('criterion 6: DELETE /api/bookmarks/:id', () => {
  it('removes the owner bookmark with 204, and leaves another owner bookmark alone', async () => {
    const { id } = (await (await send('POST', '/api/bookmarks', { runId, openalexId: 'W1' }, ALICE)).json()) as { id: number }

    expect((await send('DELETE', `/api/bookmarks/${id}`, undefined, BOB)).status).toBe(404)
    expect((await get(`/api/bookmarks/${id}`, ALICE)).status).toBe(200)

    expect((await send('DELETE', `/api/bookmarks/${id}`, undefined, ALICE)).status).toBe(204)
    expect((await get(`/api/bookmarks/${id}`, ALICE)).status).toBe(404)
    expect((await send('DELETE', `/api/bookmarks/${id}`, undefined, ALICE)).status).toBe(404)
  })

  it('rejects a request without credentials', async () => {
    expect((await send('DELETE', '/api/bookmarks/1')).status).toBe(401)
  })
})

describe('criterion 7: GET /api/bookmarks and /api/bookmarks/:id', () => {
  it('lists the owner bookmarks newest first, with snapshot fields', async () => {
    const older = (await (await send('POST', '/api/bookmarks', { runId, openalexId: 'W1' }, ALICE)).json()) as { id: number }
    const newer = (await (await send('POST', '/api/bookmarks', { runId: otherRunId, openalexId: 'W3' }, ALICE)).json()) as { id: number }

    const res = await get('/api/bookmarks', ALICE)
    expect(res.status).toBe(200)
    const rows = (await res.json()) as Array<{ id: number; title: string; claimText: string; argumentTitle: string }>
    const ids = rows.map((r) => r.id)
    expect(ids.indexOf(newer.id)).toBeLessThan(ids.indexOf(older.id))
    expect(rows.find((r) => r.id === newer.id)).toMatchObject({
      title: 'Second study',
      claimText: 'Caffeine blocks adenosine.',
      argumentTitle: 'Coffee improves focus',
    })
    expect(rows.every((r) => r.claimText !== 'Tea is calming.')).toBe(true)
  })

  it('returns one bookmark, and answers 404 to another owner or an unknown id', async () => {
    const { id } = (await (await send('POST', '/api/bookmarks', { runId, openalexId: 'W1' }, ALICE)).json()) as { id: number }
    expect((await get(`/api/bookmarks/${id}`, BOB)).status).toBe(404)
    expect((await get('/api/bookmarks/999999', ALICE)).status).toBe(404)
    expect((await get('/api/bookmarks')).status).toBe(401)
  })
})

// One argument with two claims, both of which return the same work for the owner.
async function seedSharedWork(owner: number, openalexId: string, title: string) {
  const argumentId = await createArgument(ctx.db, owner, 'Sleep', 'Sleep aids memory.')
  const tree = await storeClaimTree(ctx.db, owner, argumentId, [
    { id: 'a', parent_id: null, text: 'Sleep aids memory.', evidence: 'source', note: '', recency: 'either' },
    { id: 'b', parent_id: null, text: 'Naps help recall.', evidence: 'source', note: '', recency: 'either' },
  ])
  const claimA = tree.get('a')!
  const claimB = tree.get('b')!
  const reading = {
    queries: ['sleep memory'],
    candidates: [candidate('k1', openalexId, title)],
    selected: [{ item: candidate('k1', openalexId, title), why: 'on point' }],
    fallbackSearches: [],
  }
  const runA = await storeReading(ctx.db, owner, claimA, reading, MODELS)
  await storeReading(ctx.db, owner, claimB, reading, MODELS)
  const [row] = await ctx.db
    .select({ id: workTable.id })
    .from(workTable)
    .where(and(eq(workTable.ownerId, owner), eq(workTable.openalexId, openalexId)))
  return { argumentId, claimA, claimB, runA, workId: row.id }
}

describe('criterion 8: GET /api/works/:id', () => {
  it('rejects a request without credentials', async () => {
    expect((await get('/api/works/1')).status).toBe(401)
  })

  it('returns the work with its arguments, claims and bookmarks, each with its title', async () => {
    const seeded = await seedSharedWork(alice, 'W501', 'Sleep and memory')
    const { id: bookmarkId } = (await (await send('POST', '/api/bookmarks', { runId: seeded.runA, openalexId: 'W501' }, ALICE)).json()) as { id: number }

    const res = await get(`/api/works/${seeded.workId}`, ALICE)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      id: seeded.workId,
      title: 'Sleep and memory',
      doi: '10.1000/W501',
      openalexId: 'W501',
      arguments: [{ id: seeded.argumentId, title: 'Sleep' }],
      claims: [
        { id: seeded.claimA, text: 'Sleep aids memory.', argumentId: seeded.argumentId, argumentTitle: 'Sleep' },
        { id: seeded.claimB, text: 'Naps help recall.', argumentId: seeded.argumentId, argumentTitle: 'Sleep' },
      ],
      bookmarks: [{ id: bookmarkId, claimText: 'Sleep aids memory.', argumentTitle: 'Sleep', createdAt: expect.any(String) }],
    })
  })

  it("answers 404 for another owner's work, and leaves out another owner's claim or bookmark with the same OpenAlex id", async () => {
    const mine = await seedSharedWork(alice, 'W502', 'Sleep and memory')
    const theirs = await seedSharedWork(bob, 'W502', 'Sleep and memory')
    expect((await send('POST', '/api/bookmarks', { runId: theirs.runA, openalexId: 'W502' }, BOB)).status).toBe(201)

    expect((await get(`/api/works/${theirs.workId}`, ALICE)).status).toBe(404)
    expect((await get(`/api/works/${mine.workId}`, BOB)).status).toBe(404)
    expect((await get('/api/works/999999', ALICE)).status).toBe(404)
    expect((await get('/api/works/abc', ALICE)).status).toBe(404)

    const body = (await (await get(`/api/works/${mine.workId}`, ALICE)).json()) as { claims: Array<{ id: number }>; bookmarks: unknown[] }
    expect(body.claims.map((c) => c.id)).toEqual([mine.claimA, mine.claimB])
    expect(body.bookmarks).toEqual([])
  })
})

describe('criterion 9: workId on bookmarks', () => {
  it('includes the work id in the bookmark detail and in the list', async () => {
    const seeded = await seedSharedWork(alice, 'W503', 'Sleep and memory')
    const { id } = (await (await send('POST', '/api/bookmarks', { runId: seeded.runA, openalexId: 'W503' }, ALICE)).json()) as { id: number }

    const detail = (await (await get(`/api/bookmarks/${id}`, ALICE)).json()) as { workId?: number }
    expect(detail.workId).toBe(seeded.workId)
    const rows = (await (await get('/api/bookmarks', ALICE)).json()) as Array<{ id: number; workId?: number }>
    expect(rows.find((r) => r.id === id)?.workId).toBe(seeded.workId)
  })
})

describe('N1, N2: body limit, NUL bytes and failure logging', () => {
  it('answers 413 with a fixed body for a body over the JSON limit', async () => {
    const res = await send('POST', '/api/arguments', JSON.stringify({ text: 'x'.repeat(150_000) }), ALICE)
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: 'payload too large' })
  })

  it('answers 400 for text containing a NUL byte, and stores nothing', async () => {
    const res = await send('POST', '/api/arguments', { text: 'Coffee\u0000 helps' }, ALICE)
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'text must not contain NUL bytes' })
  })

  it('logs a failed insert without the query parameters, so the argument text stays out of the log', async () => {
    const secret = 'Secret essay line about coffee'
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    await ctx.client.exec('ALTER TABLE argument RENAME TO argument_hidden')
    try {
      const res = await send('POST', '/api/arguments', { text: secret }, ALICE)
      expect(res.status).toBe(500)
      const logged = spy.mock.calls.map((c) => c.map(String).join(' ')).join('\n')
      expect(logged).toContain('arguments route failed')
      expect(logged).not.toContain(secret)
    } finally {
      await ctx.client.exec('ALTER TABLE argument_hidden RENAME TO argument')
      spy.mockRestore()
    }
  })
})
