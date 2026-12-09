import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import type { Database } from '../db/client.ts'
import { argument, bookmark, claim, span, spanLink } from '../db/schema.ts'
import { NotFoundError } from './errors.ts'

export type SpanStatus = 'found' | 'lost'

export type SpanRecord = {
  id: number
  start: number
  end: number
  quote: string
  status: SpanStatus
  claims: { id: number; text: string }[]
  bookmarks: { id: number; title: string }[]
}

function isLowSurrogateAt(text: string, offset: number): boolean {
  const unit = text.charCodeAt(offset)
  return unit >= 0xdc00 && unit <= 0xdfff
}

/**
 * Makes a span over [start, end) of the argument's text and returns its id. The offsets are UTF-16 offsets,
 * the ones String.slice reads. A span over the same range is returned as it is, so posting a range twice makes
 * one span. Throws NotFoundError when the argument is not this owner's, and RangeError (writing nothing) when
 * the range is empty, reversed, negative or past the end of the text.
 */
export function createSpan(db: Database, ownerId: number, argumentId: number, start: number, end: number): Promise<number> {
  return db.transaction(async (tx) => {
    const [owned] = await tx
      .select({ text: argument.text })
      .from(argument)
      .where(and(eq(argument.id, argumentId), eq(argument.ownerId, ownerId)))
    if (!owned) throw new NotFoundError()
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > owned.text.length) {
      throw new RangeError('span range is outside the argument text')
    }
    // A range that starts or ends between the halves of an emoji would store a lone surrogate, which Postgres cannot keep.
    if (isLowSurrogateAt(owned.text, start) || isLowSurrogateAt(owned.text, end)) {
      throw new RangeError('span range splits a character')
    }

    const [existing] = await tx
      .select({ id: span.id })
      .from(span)
      .where(and(eq(span.argumentId, argumentId), eq(span.startOffset, start), eq(span.endOffset, end)))
    if (existing) return existing.id

    const [row] = await tx
      .insert(span)
      .values({
        ownerId,
        argumentId,
        startOffset: start,
        endOffset: end,
        quote: owned.text.slice(start, end),
        status: 'found',
      })
      .returning({ id: span.id })
    return row.id
  })
}

/** Links a span to a claim the owner holds. Linking twice is a no-op. Throws NotFoundError if either is not this owner's. */
export function linkSpanToClaim(db: Database, ownerId: number, spanId: number, claimId: number): Promise<void> {
  return insertLink(db, ownerId, spanId, { claimId })
}

/** Links a span to a bookmark the owner holds. Linking twice is a no-op. Throws NotFoundError if either is not this owner's. */
export function linkSpanToBookmark(db: Database, ownerId: number, spanId: number, bookmarkId: number): Promise<void> {
  return insertLink(db, ownerId, spanId, { bookmarkId })
}

async function insertLink(
  db: Database,
  ownerId: number,
  spanId: number,
  target: { claimId: number } | { bookmarkId: number },
): Promise<void> {
  await db.transaction(async (tx) => {
    const [owned] = await tx
      .select({ id: span.id })
      .from(span)
      .where(and(eq(span.id, spanId), eq(span.ownerId, ownerId)))
    if (!owned) throw new NotFoundError()
    if ('claimId' in target) {
      const [c] = await tx.select({ id: claim.id }).from(claim).where(and(eq(claim.id, target.claimId), eq(claim.ownerId, ownerId)))
      if (!c) throw new NotFoundError()
    } else {
      const [b] = await tx
        .select({ id: bookmark.id })
        .from(bookmark)
        .where(and(eq(bookmark.id, target.bookmarkId), eq(bookmark.ownerId, ownerId)))
      if (!b) throw new NotFoundError()
    }
    await tx
      .insert(spanLink)
      .values({ ownerId, spanId, claimId: 'claimId' in target ? target.claimId : null, bookmarkId: 'bookmarkId' in target ? target.bookmarkId : null })
      .onConflictDoNothing()
  })
}

/**
 * Re-finds each span of the argument in its current text. A span moves to the occurrence of its quote nearest its
 * previous start, so a repeated phrase does not jump. A span whose quote no longer appears is marked lost and keeps
 * its quote; bookmark snapshots are never touched. Throws NotFoundError when the argument is not this owner's.
 */
export function relocateSpans(db: Database, ownerId: number, argumentId: number, text: string): Promise<void> {
  return db.transaction(async (tx) => {
    const [owned] = await tx
      .select({ id: argument.id })
      .from(argument)
      .where(and(eq(argument.id, argumentId), eq(argument.ownerId, ownerId)))
    if (!owned) throw new NotFoundError()

    const rows = await tx
      .select({ id: span.id, start: span.startOffset, end: span.endOffset, quote: span.quote, status: span.status })
      .from(span)
      .where(and(eq(span.argumentId, argumentId), eq(span.ownerId, ownerId)))
      .orderBy(asc(span.id))

    for (const row of rows) {
      const occurrence = nearestOccurrence(text, row.quote, row.start)
      if (occurrence === undefined) {
        if (row.status !== 'lost') await tx.update(span).set({ status: 'lost' }).where(eq(span.id, row.id))
      } else {
        const end = occurrence + row.quote.length
        if (occurrence !== row.start || end !== row.end || row.status !== 'found') {
          await tx
            .update(span)
            .set({ startOffset: occurrence, endOffset: end, status: 'found' })
            .where(eq(span.id, row.id))
        }
      }
    }
  })
}

// The offset of the occurrence of quote in text nearest to near, or undefined when quote does not appear.
// Ties go to the earlier occurrence.
function nearestOccurrence(text: string, quote: string, near: number): number | undefined {
  if (quote.length === 0) return undefined
  let best: number | undefined
  let from = 0
  for (;;) {
    const at = text.indexOf(quote, from)
    if (at === -1) break
    if (best === undefined || Math.abs(at - near) < Math.abs(best - near)) best = at
    from = at + 1
  }
  return best
}

/** The argument's spans in offset order, each with the claims and bookmarks linked to it. Another owner's argument has none. */
export async function listSpans(db: Database, ownerId: number, argumentId: number): Promise<SpanRecord[]> {
  const spans = await db
    .select({ id: span.id, start: span.startOffset, end: span.endOffset, quote: span.quote, status: span.status })
    .from(span)
    .where(and(eq(span.argumentId, argumentId), eq(span.ownerId, ownerId)))
    .orderBy(asc(span.startOffset), asc(span.id))
  if (spans.length === 0) return []

  const ids = spans.map((s) => s.id)
  const claimRows = await db
    .select({ spanId: spanLink.spanId, id: claim.id, text: claim.text })
    .from(spanLink)
    .innerJoin(claim, eq(claim.id, spanLink.claimId))
    .where(and(inArray(spanLink.spanId, ids), eq(spanLink.ownerId, ownerId)))
    .orderBy(asc(claim.id))
  const bookmarkRows = await db
    .select({ spanId: spanLink.spanId, id: bookmark.id, title: sql<string>`coalesce(${bookmark.snapshotJson}->>'title', '')` })
    .from(spanLink)
    .innerJoin(bookmark, eq(bookmark.id, spanLink.bookmarkId))
    .where(and(inArray(spanLink.spanId, ids), eq(spanLink.ownerId, ownerId)))
    .orderBy(asc(bookmark.id))

  return spans.map((s) => ({
    ...s,
    status: s.status as SpanStatus,
    claims: claimRows.filter((r) => r.spanId === s.id).map(({ id, text }) => ({ id, text })),
    bookmarks: bookmarkRows.filter((r) => r.spanId === s.id).map(({ id, title }) => ({ id, title })),
  }))
}
