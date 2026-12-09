import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { users } from '../src/db/schema.ts'
import { createArgument } from '../src/data/argument.ts'
import { createBookmark, getBookmark } from '../src/data/bookmark.ts'
import { createClaim } from '../src/data/claim.ts'
import { createRun } from '../src/data/run.ts'
import { NotFoundError } from '../src/data/errors.ts'
import { upsertWork } from '../src/data/work.ts'
import {
  createSpan,
  linkSpanToBookmark,
  linkSpanToClaim,
  listSpans,
  relocateSpans,
} from '../src/data/span.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

let ctx: TestDb
let alice: number
let bob: number

const TEXT = 'Coffee is healthy. Cohorts agree on this. Coffee is healthy.'

beforeEach(async () => {
  ctx = await createTestDb()
  const rows = await ctx.db
    .insert(users)
    .values([
      { username: 'alice', passwordHash: 'not-used' },
      { username: 'bob', passwordHash: 'not-used' },
    ])
    .returning({ id: users.id })
  alice = rows[0].id
  bob = rows[1].id
})

afterEach(async () => {
  await ctx.client.close()
})

function sliceOf(text: string, start: number, end: number) {
  return text.slice(start, end)
}

describe('criterion 1: createSpan stores the range and its quoted text', () => {
  it('lists the span with the quote equal to the argument text over its range', async () => {
    const arg = await createArgument(ctx.db, alice, 'Coffee', TEXT)
    const id = await createSpan(ctx.db, alice, arg, 0, 21)
    const spans = await listSpans(ctx.db, alice, arg)
    expect(spans).toHaveLength(1)
    expect(spans[0]).toMatchObject({ id, start: 0, end: 21, quote: sliceOf(TEXT, 0, 21), status: 'found' })
  })
})

describe('criterion 2: the same range is one span', () => {
  it('returns the existing span id when the same range is created again', async () => {
    const arg = await createArgument(ctx.db, alice, 'Coffee', TEXT)
    const first = await createSpan(ctx.db, alice, arg, 0, 21)
    const again = await createSpan(ctx.db, alice, arg, 0, 21)
    expect(again).toBe(first)
    expect(await listSpans(ctx.db, alice, arg)).toHaveLength(1)
  })

  it('rejects an empty, reversed or out-of-range span with RangeError and stores nothing', async () => {
    const arg = await createArgument(ctx.db, alice, 'Coffee', TEXT)
    await expect(createSpan(ctx.db, alice, arg, 5, 5)).rejects.toBeInstanceOf(RangeError)
    await expect(createSpan(ctx.db, alice, arg, 9, 3)).rejects.toBeInstanceOf(RangeError)
    await expect(createSpan(ctx.db, alice, arg, -1, 3)).rejects.toBeInstanceOf(RangeError)
    await expect(createSpan(ctx.db, alice, arg, 0, TEXT.length + 1)).rejects.toBeInstanceOf(RangeError)
    expect(await listSpans(ctx.db, alice, arg)).toHaveLength(0)
  })
})

describe('criterion 3 and 4: one span supports many claims and bookmarks', () => {
  it('lists two claims of one argument, and a claim of a second argument and a bookmark, under one span', async () => {
    const arg = await createArgument(ctx.db, alice, 'Coffee', TEXT)
    const otherArg = await createArgument(ctx.db, alice, 'Tea', 'Tea is healthy.')
    const claimA = await createClaim(ctx.db, alice, arg, 'Coffee is healthy.')
    const claimB = await createClaim(ctx.db, alice, arg, 'Coffee helps health.')
    const claimC = await createClaim(ctx.db, alice, otherArg, 'Caffeine supports health.')
    const span = await createSpan(ctx.db, alice, arg, 0, 18)

    await linkSpanToClaim(ctx.db, alice, span, claimA)
    await linkSpanToClaim(ctx.db, alice, span, claimB)
    await linkSpanToClaim(ctx.db, alice, span, claimC)
    await linkSpanToClaim(ctx.db, alice, span, claimA) // a repeat link is a no-op

    const work = await upsertWork(ctx.db, alice, 'W1', '10.1000/w1', 'A cohort study')
    const run = await createRun(ctx.db, alice, claimA, ['q'])
    const bookmark = await createBookmark(ctx.db, alice, run, work, { claim: 'Coffee is healthy.' })
    await linkSpanToBookmark(ctx.db, alice, span, bookmark)

    const [found] = await listSpans(ctx.db, alice, arg)
    expect(found.claims.map((c) => c.id).sort()).toEqual([claimA, claimB, claimC].sort())
    expect(found.bookmarks.map((b) => b.id)).toEqual([bookmark])
    const kept = await getBookmark(ctx.db, alice, bookmark)
    expect(kept).toBeDefined()
  })
})

describe('criterion 5 and 6: re-finding after re-structuring', () => {
  it('keeps a span found at its offsets when the same wording is structured again', async () => {
    const arg = await createArgument(ctx.db, alice, 'Coffee', TEXT)
    await createSpan(ctx.db, alice, arg, 0, 18)
    await relocateSpans(ctx.db, alice, arg, TEXT)
    const [span] = await listSpans(ctx.db, alice, arg)
    expect(span).toMatchObject({ start: 0, end: 18, status: 'found' })
  })

  it('moves the span to its new offsets when the passage has shifted, and keeps it found', async () => {
    const arg = await createArgument(ctx.db, alice, 'Coffee', TEXT)
    await createSpan(ctx.db, alice, arg, 0, 18)
    const shifted = `A new opening sentence. ${TEXT}`
    await relocateSpans(ctx.db, alice, arg, shifted)
    const [span] = await listSpans(ctx.db, alice, arg)
    const start = 'A new opening sentence. '.length
    expect(span).toMatchObject({ start, end: start + 18, status: 'found', quote: 'Coffee is healthy.' })
  })

  it('chooses the occurrence nearest the old start when the quote repeats', async () => {
    const arg = await createArgument(ctx.db, alice, 'Coffee', TEXT)
    // The second "Coffee is healthy." (offset 40) is the span; the first at 0 is a repeat.
    const second = TEXT.lastIndexOf('Coffee is healthy.')
    await createSpan(ctx.db, alice, arg, second, second + 18)
    await relocateSpans(ctx.db, alice, arg, `${TEXT} And more.`)
    const [span] = await listSpans(ctx.db, alice, arg)
    expect(span).toMatchObject({ start: second, end: second + 18, status: 'found' })
  })
})

describe('criterion 7: a changed passage is lost, and bookmark snapshots stay', () => {
  it('marks a span lost when its quote no longer appears, keeps the quote, and leaves the bookmark snapshot unchanged', async () => {
    const arg = await createArgument(ctx.db, alice, 'Coffee', TEXT)
    const claim = await createClaim(ctx.db, alice, arg, 'Coffee is healthy.')
    const span = await createSpan(ctx.db, alice, arg, 0, 18)
    await linkSpanToClaim(ctx.db, alice, span, claim)
    const work = await upsertWork(ctx.db, alice, 'W1', '10.1000/w1', 'A cohort study')
    const run = await createRun(ctx.db, alice, claim, ['q'])
    const snapshot = { claim: 'Coffee is healthy.', argumentText: TEXT }
    const bookmark = await createBookmark(ctx.db, alice, run, work, snapshot)
    await linkSpanToBookmark(ctx.db, alice, span, bookmark)

    await relocateSpans(ctx.db, alice, arg, 'Tea is healthy. Cohorts agree on this.')

    const [lost] = await listSpans(ctx.db, alice, arg)
    expect(lost).toMatchObject({ id: span, status: 'lost', quote: 'Coffee is healthy.' })
    expect(lost.bookmarks.map((b) => b.id)).toEqual([bookmark])
    const kept = await getBookmark(ctx.db, alice, bookmark)
    expect(kept?.snapshot).toEqual(snapshot)
  })
})

describe('criterion 8: spans are private to their owner', () => {
  it('answers NotFoundError for another owner\'s argument, claim or bookmark, and writes nothing', async () => {
    const arg = await createArgument(ctx.db, alice, 'Coffee', TEXT)
    const claim = await createClaim(ctx.db, alice, arg, 'Coffee is healthy.')
    const span = await createSpan(ctx.db, alice, arg, 0, 18)

    await expect(createSpan(ctx.db, bob, arg, 0, 18)).rejects.toBeInstanceOf(NotFoundError)
    await expect(linkSpanToClaim(ctx.db, bob, span, claim)).rejects.toBeInstanceOf(NotFoundError)
    expect(await listSpans(ctx.db, bob, arg)).toEqual([])
    const [only] = await listSpans(ctx.db, alice, arg)
    expect(only.claims).toHaveLength(0)
  })
})
