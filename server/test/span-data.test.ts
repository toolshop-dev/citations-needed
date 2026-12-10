import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bookmark as bookmarkTable, span, users } from '../src/db/schema.ts'
import { eq } from 'drizzle-orm'
import { createArgument } from '../src/data/argument.ts'
import { createBookmark, getBookmark } from '../src/data/bookmark.ts'
import { createClaim } from '../src/data/claim.ts'
import { createRun } from '../src/data/run.ts'
import { NotFoundError } from '../src/data/errors.ts'
import { upsertWork } from '../src/data/work.ts'
import {
  createSpan,
  insertSpanRow,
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

describe('a range never splits a surrogate pair', () => {
  it('rejects a range that starts or ends inside an emoji, and keeps a range that covers it whole', async () => {
    const emoji = 'ab\u{1F600}cd' // the emoji is two UTF-16 units, at offsets 2 and 3
    const arg = await createArgument(ctx.db, alice, 'Emoji', emoji)
    await expect(createSpan(ctx.db, alice, arg, 2, 3)).rejects.toBeInstanceOf(RangeError)
    await expect(createSpan(ctx.db, alice, arg, 3, 5)).rejects.toBeInstanceOf(RangeError)
    const whole = await createSpan(ctx.db, alice, arg, 2, 4)
    const [span] = await listSpans(ctx.db, alice, arg)
    expect(span).toMatchObject({ id: whole, quote: '\u{1F600}', status: 'found' })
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

describe('criterion 8: a bookmark of another owner cannot be linked', () => {
  it('answers NotFoundError and links nothing', async () => {
    const arg = await createArgument(ctx.db, alice, 'Coffee', TEXT)
    const claim = await createClaim(ctx.db, alice, arg, 'Coffee is healthy.')
    const span = await createSpan(ctx.db, alice, arg, 0, 18)
    const bobArg = await createArgument(ctx.db, bob, 'Tea', 'Tea is calming.')
    const bobClaim = await createClaim(ctx.db, bob, bobArg, 'Tea is calming.')
    const work = await upsertWork(ctx.db, bob, 'W9', '10.1000/w9', 'Tea study')
    const bobRun = await createRun(ctx.db, bob, bobClaim, ['q'])
    const bobBookmark = await createBookmark(ctx.db, bob, bobRun, work, { title: 'Tea study' })

    await expect(linkSpanToBookmark(ctx.db, alice, span, bobBookmark)).rejects.toBeInstanceOf(NotFoundError)
    await expect(linkSpanToClaim(ctx.db, alice, span, bobClaim)).rejects.toBeInstanceOf(NotFoundError)
    const [only] = await listSpans(ctx.db, alice, arg)
    expect(only.bookmarks).toEqual([])
    expect(only.claims.map((c) => c.id)).not.toContain(bobClaim)
    expect(claim).toBeGreaterThan(0)
  })
})


describe('criterion A1: the database refuses a second span over one range of one argument', () => {
  it('rejects a direct insert of a span over the same argument and range', async () => {
    const arg = await createArgument(ctx.db, alice, 'Coffee', TEXT)
    await createSpan(ctx.db, alice, arg, 0, 21)
    await expect(
      ctx.db.insert(span).values({
        ownerId: alice,
        argumentId: arg,
        startOffset: 0,
        endOffset: 21,
        quote: sliceOf(TEXT, 0, 21),
        status: 'found',
      }),
    ).rejects.toThrow()
    expect(await listSpans(ctx.db, alice, arg)).toHaveLength(1)
  })
})

describe('criterion A2: concurrent creates of one range make one span', () => {
  it('resolves two concurrent createSpan calls for one range to one id and one row', async () => {
    const arg = await createArgument(ctx.db, alice, 'Coffee', TEXT)
    const [a, b] = await Promise.all([createSpan(ctx.db, alice, arg, 0, 21), createSpan(ctx.db, alice, arg, 0, 21)])
    expect(a).toBe(b)
    expect(await listSpans(ctx.db, alice, arg)).toHaveLength(1)
  })
})

describe('criterion A4: relocation that lands two spans on one occurrence merges them', () => {
  it('leaves one span holding the claim and the bookmark links of both, and does not throw', async () => {
    const arg = await createArgument(ctx.db, alice, 'Coffee', TEXT)
    const claimA = await createClaim(ctx.db, alice, arg, 'Coffee is healthy.')
    const claimB = await createClaim(ctx.db, alice, arg, 'Coffee helps health.')
    const first = await createSpan(ctx.db, alice, arg, 0, 18)
    const second = await createSpan(ctx.db, alice, arg, TEXT.lastIndexOf('Coffee is healthy.'), TEXT.length)
    await linkSpanToClaim(ctx.db, alice, first, claimA)
    await linkSpanToClaim(ctx.db, alice, second, claimB)
    const work = await upsertWork(ctx.db, alice, 'W1', '10.1000/w1', 'A cohort study')
    const run = await createRun(ctx.db, alice, claimA, ['q'])
    const bookmark = await createBookmark(ctx.db, alice, run, work, { claim: 'Coffee is healthy.' })
    await linkSpanToBookmark(ctx.db, alice, second, bookmark)

    await relocateSpans(ctx.db, alice, arg, 'Coffee is healthy. Cohorts agree on this. Tea.')

    const spans = await listSpans(ctx.db, alice, arg)
    expect(spans).toHaveLength(1)
    expect(spans[0]).toMatchObject({ id: first, start: 0, end: 18, status: 'found' })
    expect(spans[0].claims.map((c) => c.id).sort()).toEqual([claimA, claimB].sort())
    expect(spans[0].bookmarks.map((b) => b.id)).toEqual([bookmark])
  })

  it('swaps two spans whose ranges trade places, without a unique-key clash', async () => {
    const swapText = 'Alpha. Gamma.'
    const arg = await createArgument(ctx.db, alice, 'Swap', swapText)
    const alpha = await createSpan(ctx.db, alice, arg, 0, 5)
    const gamma = await createSpan(ctx.db, alice, arg, 7, 12)
    await relocateSpans(ctx.db, alice, arg, 'Gamma. Alpha.')
    const spans = await listSpans(ctx.db, alice, arg)
    expect(spans.map((s) => [s.id, s.start, s.end, s.status])).toEqual([
      [gamma, 0, 5, 'found'],
      [alpha, 7, 12, 'found'],
    ])
  })
})

describe('F1: the insert path returns the existing span when the range is already taken', () => {
  // createSpan's select finds nothing under a concurrent create, so the insert meets the unique index. insertSpanRow
  // is that insert; a row written before it stands in for the concurrent writer, so the conflict branch runs.
  it('returns the id of the row that holds the range and writes no second row', async () => {
    const arg = await createArgument(ctx.db, alice, 'Coffee', TEXT)
    const [existing] = await ctx.db
      .insert(span)
      .values({ ownerId: alice, argumentId: arg, startOffset: 0, endOffset: 21, quote: sliceOf(TEXT, 0, 21), status: 'found' })
      .returning({ id: span.id })
    const id = await insertSpanRow(ctx.db, {
      ownerId: alice,
      argumentId: arg,
      startOffset: 0,
      endOffset: 21,
      quote: sliceOf(TEXT, 0, 21),
    })
    expect(id).toBe(existing.id)
    expect(await listSpans(ctx.db, alice, arg)).toHaveLength(1)
  })
})

describe('F2: a merge keeps the found span, not a lost one with a lower id', () => {
  it('keeps the found span with its quote and offsets, and moves the lost span\'s links onto it', async () => {
    const arg = await createArgument(ctx.db, alice, 'AB', 'A B')
    const claimA = await createClaim(ctx.db, alice, arg, 'A is a letter.')
    const claimB = await createClaim(ctx.db, alice, arg, 'B is a letter.')
    const lost = await createSpan(ctx.db, alice, arg, 0, 1) // quote "A"; lower id
    const found = await createSpan(ctx.db, alice, arg, 2, 3) // quote "B"
    await linkSpanToClaim(ctx.db, alice, lost, claimA)
    await linkSpanToClaim(ctx.db, alice, found, claimB)

    await relocateSpans(ctx.db, alice, arg, 'B C')

    const spans = await listSpans(ctx.db, alice, arg)
    expect(spans).toHaveLength(1)
    expect(spans[0]).toMatchObject({ id: found, start: 0, end: 1, quote: 'B', status: 'found' })
    expect(spans[0].claims.map((c) => c.id).sort()).toEqual([claimA, claimB].sort())
  })
})

describe('F4: a span links only to a bookmark found in the same argument', () => {
  it('answers NotFoundError for a bookmark whose run belongs to another argument, and links nothing', async () => {
    const argA = await createArgument(ctx.db, alice, 'Coffee', TEXT)
    const argB = await createArgument(ctx.db, alice, 'Tea', 'Tea is calming.')
    const claimA = await createClaim(ctx.db, alice, argA, 'Coffee is healthy.')
    const spanB = await createSpan(ctx.db, alice, argB, 0, 12)
    const work = await upsertWork(ctx.db, alice, 'W1', '10.1000/w1', 'A cohort study')
    const run = await createRun(ctx.db, alice, claimA, ['q'])
    const bookmarkA = await createBookmark(ctx.db, alice, run, work, { claim: 'Coffee is healthy.' })

    await expect(linkSpanToBookmark(ctx.db, alice, spanB, bookmarkA)).rejects.toBeInstanceOf(NotFoundError)
    const spans = await listSpans(ctx.db, alice, argB)
    expect(spans[0].bookmarks).toEqual([])
  })

  it('answers NotFoundError for a bookmark whose run was deleted, since it no longer knows its argument', async () => {
    const arg = await createArgument(ctx.db, alice, 'Coffee', TEXT)
    const claim = await createClaim(ctx.db, alice, arg, 'Coffee is healthy.')
    const span = await createSpan(ctx.db, alice, arg, 0, 18)
    const work = await upsertWork(ctx.db, alice, 'W1', '10.1000/w1', 'A cohort study')
    const run = await createRun(ctx.db, alice, claim, ['q'])
    const bookmark = await createBookmark(ctx.db, alice, run, work, { claim: 'Coffee is healthy.' })
    await ctx.db.update(bookmarkTable).set({ runId: null }).where(eq(bookmarkTable.id, bookmark))

    await expect(linkSpanToBookmark(ctx.db, alice, span, bookmark)).rejects.toBeInstanceOf(NotFoundError)
    const [only] = await listSpans(ctx.db, alice, arg)
    expect(only.bookmarks).toEqual([])
  })

  it('still links a bookmark whose run belongs to the span\'s own argument', async () => {
    const arg = await createArgument(ctx.db, alice, 'Coffee', TEXT)
    const claim = await createClaim(ctx.db, alice, arg, 'Coffee is healthy.')
    const span = await createSpan(ctx.db, alice, arg, 0, 18)
    const work = await upsertWork(ctx.db, alice, 'W1', '10.1000/w1', 'A cohort study')
    const run = await createRun(ctx.db, alice, claim, ['q'])
    const bookmark = await createBookmark(ctx.db, alice, run, work, { claim: 'Coffee is healthy.' })

    await linkSpanToBookmark(ctx.db, alice, span, bookmark)
    const [only] = await listSpans(ctx.db, alice, arg)
    expect(only.bookmarks.map((b) => b.id)).toEqual([bookmark])
  })
})
