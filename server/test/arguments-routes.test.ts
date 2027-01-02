import { mkdtempSync, writeFileSync } from 'node:fs'
import { fakeSession, sessionCookie } from './support/session.ts'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.ts'
import { createArgument } from '../src/data/argument.ts'
import { storeClaimTree, updateClaimText } from '../src/data/claim.ts'
import { argument as argumentTable } from '../src/db/schema.ts'
import { storeReading } from '../src/data/candidate.ts'
import type { Candidate, Work } from '../src/pipeline/find-reading.ts'
import { createUser } from '../src/data/users.ts'
import { createBookmark } from '../src/data/bookmark.ts'
import { upsertWork } from '../src/data/work.ts'
import { work as workTable } from '../src/db/schema.ts'
import { and, eq } from 'drizzle-orm'
import { createTestDb, type TestDb } from './support/pglite.ts'

const ALICE = { name: 'alice', password: 'alice-test-password' }
const BOB = { name: 'bob', password: 'bob-test-password' }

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
  alice = await createUser(ctx.db, 'wos_' + ALICE.name)
  bob = await createUser(ctx.db, 'wos_' + BOB.name)

  // Alice: two arguments, the first with three claims (two flagged) and a bookmarked reading.
  argumentId = await createArgument(ctx.db, alice, 'Coffee improves focus', 'Coffee improves focus.\nCaffeine blocks adenosine.')
  const tree = await storeClaimTree(ctx.db, alice, argumentId, [
    { id: 'p', text: 'Coffee improves focus.', evidence: 'source', note: 'needs a trial', recency: 'recent', sub_claims: ['Caffeine blocks adenosine.'] },
    { id: 'c', text: 'Caffeine blocks adenosine.', evidence: 'statistic', note: '', recency: 'either', sub_claims: [] },
    { id: 'h', text: 'Coffee is a drink.', evidence: 'none', note: '', recency: 'foundational', sub_claims: [] },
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
    { id: 'b', text: 'Tea is calming.', evidence: 'source', note: '', recency: 'either', sub_claims: [] },
  ])).get('b')!
  bobRunId = await storeReading(ctx.db, bob, bobClaimId, {
    queries: ['tea calm'],
    candidates: [candidate('k1', 'W1', 'Caffeine and attention')],
    selected: [],
    fallbackSearches: [],
  }, MODELS)

  const app = createApp({
    session: fakeSession(),
    secureCookie: false,
    appOrigin: 'http://127.0.0.1',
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
      { id: 'n', text: 'A new claim.', evidence: 'logic_gap', note: '', recency: 'either', sub_claims: [] },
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
      evidence: 'source',
      note: 'needs a trial',
      recency: 'recent',
      hasReading: false,
    })
    expect(new Set(body.claims.map((c) => c.id)).size, 'each claim is listed once').toBe(body.claims.length)
    for (const c of body.claims) expect(c, 'claims are flat: no parent_id').not.toHaveProperty('parent_id')
    expect(byText['Caffeine blocks adenosine.']).toMatchObject({
      id: String(claimIdWithReading),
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
    { id: 'a', text: 'Sleep aids memory.', evidence: 'source', note: '', recency: 'either', sub_claims: [] },
    { id: 'b', text: 'Naps help recall.', evidence: 'source', note: '', recency: 'either', sub_claims: [] },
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

describe('AC1: PATCH /api/bookmarks/:id', () => {
  async function newBookmark() {
    const { id } = (await (await send('POST', '/api/bookmarks', { runId, openalexId: 'W1' }, ALICE)).json()) as { id: number }
    return id
  }

  it('sets the status of the owner bookmark and returns it', async () => {
    const id = await newBookmark()
    expect((await (await get(`/api/bookmarks/${id}`, ALICE)).json() as { status: string }).status).toBe('to_read')

    const res = await send('PATCH', `/api/bookmarks/${id}`, { status: 'used' }, ALICE)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ id, status: 'used' })
    expect(await (await get(`/api/bookmarks/${id}`, ALICE)).json()).toMatchObject({ status: 'used' })
  })

  it('answers 400 for a status outside the four values, and changes nothing', async () => {
    const id = await newBookmark()
    await send('PATCH', `/api/bookmarks/${id}`, { status: 'read' }, ALICE)
    expect((await send('PATCH', `/api/bookmarks/${id}`, { status: 'archived' }, ALICE)).status).toBe(400)
    expect((await send('PATCH', `/api/bookmarks/${id}`, {}, ALICE)).status).toBe(400)
    expect((await send('PATCH', `/api/bookmarks/${id}`, '{not json', ALICE)).status).toBe(400)
    expect(await (await get(`/api/bookmarks/${id}`, ALICE)).json()).toMatchObject({ status: 'read' })
  })

  it("answers 404 for another owner's bookmark and leaves it unchanged", async () => {
    const id = await newBookmark()
    await send('PATCH', `/api/bookmarks/${id}`, { status: 'read' }, ALICE)
    expect((await send('PATCH', `/api/bookmarks/${id}`, { status: 'rejected' }, BOB)).status).toBe(404)
    expect(await (await get(`/api/bookmarks/${id}`, ALICE)).json()).toMatchObject({ status: 'read' })
  })

  it('rejects a request without credentials', async () => {
    expect((await send('PATCH', '/api/bookmarks/1', { status: 'read' })).status).toBe(401)
  })
})

describe('AC2: POST /api/bookmarks/:id/notes', () => {
  async function newBookmark() {
    const { id } = (await (await send('POST', '/api/bookmarks', { runId, openalexId: 'W1' }, ALICE)).json()) as { id: number }
    return id
  }

  it('adds a note and answers 201 with its id; the detail lists notes newest first with id, text and savedAt', async () => {
    const id = await newBookmark()
    const first = await send('POST', `/api/bookmarks/${id}/notes`, { text: 'First thought' }, ALICE)
    expect(first.status).toBe(201)
    const firstId = ((await first.json()) as { id: number }).id
    expect(typeof firstId).toBe('number')
    await new Promise((r) => setTimeout(r, 5))
    const second = (await (await send('POST', `/api/bookmarks/${id}/notes`, { text: 'Second thought' }, ALICE)).json()) as { id: number }

    const detail = (await (await get(`/api/bookmarks/${id}`, ALICE)).json()) as { notes: Array<Record<string, unknown>> }
    expect(detail.notes.map((n) => n.text)).toEqual(['Second thought', 'First thought'])
    expect(detail.notes[0]).toMatchObject({ id: second.id, text: 'Second thought' })
    expect(typeof detail.notes[0].savedAt).toBe('string')
    expect(Number.isNaN(Date.parse(detail.notes[0].savedAt as string))).toBe(false)
  })

  it('answers 400 for empty, NUL-containing or over-2000-character text, and stores nothing', async () => {
    const id = await newBookmark()
    const before = ((await (await get(`/api/bookmarks/${id}`, ALICE)).json()) as { notes: unknown[] }).notes.length
    expect((await send('POST', `/api/bookmarks/${id}/notes`, { text: '   ' }, ALICE)).status).toBe(400)
    expect((await send('POST', `/api/bookmarks/${id}/notes`, {}, ALICE)).status).toBe(400)
    expect((await send('POST', `/api/bookmarks/${id}/notes`, { text: 'a\u0000b' }, ALICE)).status).toBe(400)
    expect((await send('POST', `/api/bookmarks/${id}/notes`, { text: 'x'.repeat(2001) }, ALICE)).status).toBe(400)
    expect((await send('POST', `/api/bookmarks/${id}/notes`, { text: 'x'.repeat(2000) }, ALICE)).status).toBe(201)
    const after = ((await (await get(`/api/bookmarks/${id}`, ALICE)).json()) as { notes: unknown[] }).notes.length
    expect(after).toBe(before + 1)
  })

  it("answers 404 for another owner's bookmark, and 401 without credentials", async () => {
    const id = await newBookmark()
    expect((await send('POST', `/api/bookmarks/${id}/notes`, { text: 'mine' }, BOB)).status).toBe(404)
    expect((await send('POST', `/api/bookmarks/${id}/notes`, { text: 'mine' })).status).toBe(401)
  })
})

describe('AC3: DELETE /api/bookmarks/:id/notes/:noteId', () => {
  it("removes that note with 204, and answers 404 for another owner's note, which stays", async () => {
    const { id } = (await (await send('POST', '/api/bookmarks', { runId, openalexId: 'W1' }, ALICE)).json()) as { id: number }
    const { id: noteId } = (await (await send('POST', `/api/bookmarks/${id}/notes`, { text: 'to delete' }, ALICE)).json()) as { id: number }

    expect((await send('DELETE', `/api/bookmarks/${id}/notes/${noteId}`, undefined, BOB)).status).toBe(404)
    const kept = (await (await get(`/api/bookmarks/${id}`, ALICE)).json()) as { notes: Array<{ id: number }> }
    expect(kept.notes.map((n) => n.id)).toContain(noteId)

    expect((await send('DELETE', `/api/bookmarks/${id}/notes/${noteId}`, undefined, ALICE)).status).toBe(204)
    const gone = (await (await get(`/api/bookmarks/${id}`, ALICE)).json()) as { notes: Array<{ id: number }> }
    expect(gone.notes.map((n) => n.id)).not.toContain(noteId)
    expect((await send('DELETE', `/api/bookmarks/${id}/notes/${noteId}`, undefined, ALICE)).status).toBe(404)
  })
})

describe('AC4: a bookmark stores its provenance when it is saved', () => {
  it('keeps the reason, claim path, evidence, recency, gap note, sub-claims, queries, candidates, models, argument text and saved time, unchanged by later edits', async () => {
    const arg = await createArgument(ctx.db, alice, 'Sleep matters', 'Sleep matters.\nNaps help.')
    const tree = await storeClaimTree(ctx.db, alice, arg, [
      { id: 'r', text: 'Sleep matters.', evidence: 'none', note: '', recency: 'either', sub_claims: ['Naps help.'] },
      { id: 'c', text: 'Naps help.', evidence: 'statistic', note: 'needs a trial', recency: 'recent', sub_claims: ['Naps aid memory.'] },
      { id: 'g', text: 'Naps aid memory.', evidence: 'none', note: '', recency: 'either', sub_claims: [] },
    ])
    const napClaim = tree.get('c')!
    const napRun = await storeReading(ctx.db, alice, napClaim, {
      queries: ['nap study'],
      candidates: [candidate('k1', 'W9', 'Nap study'), candidate('k2', 'W8', 'Other study')],
      selected: [{ item: candidate('k1', 'W9', 'Nap study'), why: 'tests naps' }],
      fallbackSearches: [],
    }, MODELS, ['Naps aid memory.'])

    const { id } = (await (await send('POST', '/api/bookmarks', { runId: napRun, openalexId: 'W9' }, ALICE)).json()) as { id: number }
    const read = async () => ((await (await get(`/api/bookmarks/${id}`, ALICE)).json()) as { provenance?: Record<string, unknown> }).provenance
    const saved = await read()
    expect(saved).toMatchObject({
      why: 'tests naps',
      claimPath: ['Naps help.'],
      evidence: 'statistic',
      recency: 'recent',
      gapNote: 'needs a trial',
      subClaims: ['Naps aid memory.'],
      queries: ['nap study'],
      candidates: [
        { id: 'k1', title: 'Nap study', openalexId: 'W9', chosen: true },
        { id: 'k2', title: 'Other study', openalexId: 'W8', chosen: false },
      ],
      models: {
        plan: { model: 'fake:plan', effort: 'low' },
        select: { model: 'fake:select', effort: 'medium' },
      },
      argumentText: 'Sleep matters.\nNaps help.',
    })
    expect(Number.isNaN(Date.parse(String(saved?.savedAt)))).toBe(false)

    await ctx.db.update(argumentTable).set({ text: 'Sleep is optional.' }).where(eq(argumentTable.id, arg))
    await updateClaimText(ctx.db, alice, napClaim, 'Naps do nothing.')
    expect(await read()).toEqual(saved)
  })
})

describe('AC5: GET /api/bookmarks/:id crossReferences', () => {
  it('lists every claim of the owner whose run surfaced the work, with selected and current marked, and the other bookmarks of the work', async () => {
    // The focus claim also surfaces W1, but does not select it.
    const focusRun = await storeReading(ctx.db, alice, claimId, {
      queries: ['focus trial'],
      candidates: [candidate('k1', 'W1', 'Caffeine and attention')],
      selected: [],
      fallbackSearches: [],
    }, MODELS)
    const adenosine = (await (await send('POST', '/api/bookmarks', { runId, openalexId: 'W1' }, ALICE)).json()) as { id: number }
    const focus = (await (await send('POST', '/api/bookmarks', { runId: focusRun, openalexId: 'W1' }, ALICE)).json()) as { id: number }

    const detail = (await (await get(`/api/bookmarks/${adenosine.id}`, ALICE)).json()) as { crossReferences: Record<string, unknown> }
    expect(detail.crossReferences).toEqual({
      surfacedFor: [
        { claimId: String(claimId), text: 'Coffee improves focus.', selected: false, current: false },
        { claimId: String(claimIdWithReading), text: 'Caffeine blocks adenosine.', selected: true, current: true },
      ],
      otherBookmarks: [{ id: focus.id, claimText: 'Coffee improves focus.' }],
    })

    const other = (await (await get(`/api/bookmarks/${focus.id}`, ALICE)).json()) as { crossReferences: { otherBookmarks: unknown[] } }
    expect(other.crossReferences.otherBookmarks).toEqual([{ id: adenosine.id, claimText: 'Caffeine blocks adenosine.' }])
  })
})

describe('AC6: GET /api/claims/:id/reading gives alsoSurfacedFor on each selected item', () => {
  it("lists the texts of the owner's other claims whose runs surfaced the same work, and [] when none", async () => {
    // The focus claim surfaces W3, which the saved reading of the adenosine claim selected.
    await storeReading(ctx.db, alice, claimId, {
      queries: ['focus'],
      candidates: [candidate('k1', 'W3', 'Second study')],
      selected: [],
      fallbackSearches: [],
    }, MODELS)
    const body = (await (await get(`/api/claims/${claimIdWithReading}/reading`, ALICE)).json()) as {
      selected: Array<{ item: { openalexId: string }; alsoSurfacedFor: string[] }>
    }
    expect(body.selected.map((s) => [s.item.openalexId, s.alsoSurfacedFor])).toEqual([['W3', ['Coffee improves focus.']]])

    const none = (await (await get(`/api/claims/${claimId}/reading`, ALICE)).json()) as { selected: unknown[] }
    expect(none.selected).toEqual([])
  })
})

describe('N1, N2: body limit, NUL bytes and failure logging', () => {
  it('answers 413 with a fixed body for a body over the JSON limit', async () => {
    const res = await send('POST', '/api/arguments', JSON.stringify({ text: 'x'.repeat(150_000) }), ALICE)
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: 'payload too large', requestId: res.headers.get('x-request-id') })
  })

  it('answers 400 for text containing a NUL byte, and stores nothing', async () => {
    const res = await send('POST', '/api/arguments', { text: 'Coffee\u0000 helps' }, ALICE)
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'text must not contain NUL bytes', requestId: res.headers.get('x-request-id') })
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

describe('R10: GET /api/bookmarks/export', () => {
  type Export = { version: number; exportedAt: string; bookmarks: Array<Record<string, unknown> & { id: number }> }

  it('rejects a request without credentials', async () => {
    expect((await get('/api/bookmarks/export')).status).toBe(401)
  })

  it('returns every bookmark of the owner in list order, with its status, provenance and notes newest first', async () => {
    const { id } = (await (await send('POST', '/api/bookmarks', { runId: otherRunId, openalexId: 'W3' }, ALICE)).json()) as { id: number }
    await send('PATCH', `/api/bookmarks/${id}`, { status: 'used' }, ALICE)
    await send('POST', `/api/bookmarks/${id}/notes`, { text: 'Older note' }, ALICE)
    await new Promise((r) => setTimeout(r, 5))
    await send('POST', `/api/bookmarks/${id}/notes`, { text: 'Newer note' }, ALICE)

    const res = await get('/api/bookmarks/export', ALICE)
    expect(res.status).toBe(200)
    const body = (await res.json()) as Export
    expect(body.version).toBe(1)
    expect(Number.isNaN(Date.parse(body.exportedAt))).toBe(false)

    const list = (await (await get('/api/bookmarks', ALICE)).json()) as Array<{ id: number }>
    expect(body.bookmarks.map((b) => b.id)).toEqual(list.map((b) => b.id))

    const detail = (await (await get(`/api/bookmarks/${id}`, ALICE)).json()) as Record<string, unknown>
    const exported = body.bookmarks.find((b) => b.id === id)!
    expect(exported).toMatchObject({ title: 'Second study', doi: '10.1000/W3', openalexId: 'W3', status: 'used', claimText: detail.claimText })
    expect(exported.provenance).toEqual(detail.provenance)
    expect(exported.provenance).toMatchObject({ why: 'newer', queries: ['caffeine focus review'] })
    expect((exported.notes as Array<{ text: string }>).map((n) => n.text)).toEqual(['Newer note', 'Older note'])
    expect(exported).not.toHaveProperty('runId')
    expect(exported).not.toHaveProperty('workId')
  })

  it("leaves out another owner's bookmarks and notes", async () => {
    const { id } = (await (await send('POST', '/api/bookmarks', { runId: bobRunId, openalexId: 'W1' }, BOB)).json()) as { id: number }
    await send('POST', `/api/bookmarks/${id}/notes`, { text: 'A private note of Bob' }, BOB)

    const text = await (await get('/api/bookmarks/export', ALICE)).text()
    expect((JSON.parse(text) as Export).bookmarks.map((b) => b.id)).not.toContain(id)
    expect(text).not.toContain('A private note of Bob')
    const bobs = (await (await get('/api/bookmarks/export', BOB)).json()) as Export
    const bobList = (await (await get('/api/bookmarks', BOB)).json()) as Array<{ id: number }>
    expect(bobs.bookmarks.map((b) => b.id)).toEqual(bobList.map((b) => b.id))
    expect(bobs.bookmarks.find((b) => b.id === id)?.notes).toMatchObject([{ text: 'A private note of Bob' }])
  })
})

describe('R11: the work type and citation count in the list and the export', () => {
  type Export = { version: number; bookmarks: Array<Record<string, unknown> & { id: number }> }

  it('carry the type and count of a new bookmark, and null for one saved before they were kept, without changing the other fields', async () => {
    const { id: freshId } = (await (await send('POST', '/api/bookmarks', { runId: otherRunId, openalexId: 'W3' }, ALICE)).json()) as { id: number }
    const workId = await upsertWork(ctx.db, alice, 'W9', '10.1000/W9', 'Saved before the count')
    const oldId = await createBookmark(ctx.db, alice, otherRunId, workId, {
      title: 'Saved before the count',
      url: 'https://example.org/W9',
      authors: 'K. Osei',
      year: '2019',
      venue: '',
      access: 'open access',
      abstract: '',
      doi: '10.1000/W9',
      openalexId: 'W9',
      claimText: 'Coffee is a drink.',
      argumentTitle: 'Coffee improves focus',
      provenance: null,
    })

    const body = (await (await get('/api/bookmarks/export', ALICE)).json()) as Export
    expect(body.version).toBe(1)
    const fresh = body.bookmarks.find((b) => b.id === freshId)!
    expect(fresh).toMatchObject({ type: 'article', citations: 12, title: 'Second study', openalexId: 'W3' })
    const old = body.bookmarks.find((b) => b.id === oldId)!
    expect(old).toMatchObject({ type: null, citations: null, title: 'Saved before the count', year: '2019', status: 'to_read' })
    expect(old).toHaveProperty('type', null)
    expect(old).toHaveProperty('citations', null)

    const list = (await (await get('/api/bookmarks', ALICE)).json()) as Array<Record<string, unknown> & { id: number }>
    expect(list.find((b) => b.id === oldId)).toMatchObject({ type: null, citations: null })
    expect(list.find((b) => b.id === freshId)).toMatchObject({ type: 'article', citations: 12 })
  })
})
