import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import type { Database } from '../db/client.ts'
import { argument, bookmark, claim, span, spanLink } from '../db/schema.ts'
import { argumentIdOfBookmark } from './bookmark.ts'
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

    return insertSpanRow(tx, {
      ownerId,
      argumentId,
      startOffset: start,
      endOffset: end,
      quote: owned.text.slice(start, end),
    })
  })
}

/**
 * Inserts a span over one range and returns its id, or the id of the span already over that range. The insert
 * ignores a conflict on the range, so two creates racing for one range both return one id; the select then reads
 * the row the other create committed. Run it inside the transaction that checked the argument.
 */
export async function insertSpanRow(
  tx: Database,
  values: { ownerId: number; argumentId: number; startOffset: number; endOffset: number; quote: string },
): Promise<number> {
  const [inserted] = await tx
    .insert(span)
    .values({ ...values, status: 'found' })
    .onConflictDoNothing({ target: [span.argumentId, span.startOffset, span.endOffset] })
    .returning({ id: span.id })
  if (inserted) return inserted.id
  const [existing] = await tx
    .select({ id: span.id })
    .from(span)
    .where(and(eq(span.argumentId, values.argumentId), eq(span.startOffset, values.startOffset), eq(span.endOffset, values.endOffset)))
  return existing.id
}

/** Links a span to a claim the owner holds. Linking twice is a no-op. Throws NotFoundError if either is not this owner's. */
export function linkSpanToClaim(db: Database, ownerId: number, spanId: number, claimId: number): Promise<void> {
  return insertLink(db, ownerId, spanId, { claimId })
}

/**
 * Links a span to a bookmark the owner holds, in the same argument as the span. Linking twice is a no-op. Throws NotFoundError
 * if the span or bookmark is not this owner's, or if the bookmark was found in another argument or in none.
 */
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
      .select({ id: span.id, argumentId: span.argumentId })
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
      // A bookmark shows the passages of its own argument only. A bookmark with no argument (its run was deleted) is
      // refused too, so the span cannot be linked to a bookmark the owner cannot place in any argument.
      const bookmarkArgument = await argumentIdOfBookmark(tx, ownerId, target.bookmarkId)
      if (bookmarkArgument === null || bookmarkArgument !== owned.argumentId) throw new NotFoundError()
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
  return db.transaction((tx) => relocateSpansIn(tx, ownerId, argumentId, text))
}

/**
 * The relocation of relocateSpans, run on the given transaction so a caller can make it part of a larger write.
 * Two spans can land on one range, which the unique index would refuse. One span of each range is kept (see below);
 * the others' links move to it and they are deleted. Then the ranges that change are parked outside the text, so a
 * swap of two ranges does not clash with itself, and only then are the final ranges written.
 */
export async function relocateSpansIn(tx: Database, ownerId: number, argumentId: number, text: string): Promise<void> {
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

  // Where each span belongs now. A lost span keeps its range and its quote.
  const plans = rows.map((row) => {
    const occurrence = nearestOccurrence(text, row.quote, row.start)
    if (occurrence === undefined) return { ...row, start: row.start, end: row.end, status: 'lost' as const }
    return { ...row, start: occurrence, end: occurrence + row.quote.length, status: 'found' as const }
  })

  // Spans whose final range is shared keep one of their number: a found span over a lost one, then the lowest id.
  // A lost span keeps its old quote, so it must not stand for a found passage. The others give their links to the keeper and are deleted.
  const keeperOf = new Map<string, number>()
  const byKeeping = [...plans].sort((a, b) => Number(b.status === 'found') - Number(a.status === 'found') || a.id - b.id)
  for (const plan of byKeeping) {
    const key = `${plan.start}:${plan.end}`
    if (!keeperOf.has(key)) keeperOf.set(key, plan.id)
  }
  const kept: typeof plans = []
  for (const plan of plans) {
    const keeper = keeperOf.get(`${plan.start}:${plan.end}`)!
    if (keeper === plan.id) {
      kept.push(plan)
      continue
    }
    await tx.execute(sql`
      INSERT INTO span_link (owner_id, span_id, claim_id, bookmark_id)
      SELECT owner_id, ${keeper}::integer, claim_id, bookmark_id FROM span_link WHERE span_id = ${plan.id}::integer
      ON CONFLICT DO NOTHING`)
    await tx.delete(span).where(eq(span.id, plan.id))
  }

  // Park every kept span whose range changes, outside the text, before any final range is written.
  const current = new Map(rows.map((r) => [r.id, r]))
  const moving = kept.filter((p) => {
    const was = current.get(p.id)!
    return was.start !== p.start || was.end !== p.end
  })
  for (const plan of moving) {
    const parked = PARK_BASE + plan.id
    await tx.update(span).set({ startOffset: parked, endOffset: parked + 1 }).where(eq(span.id, plan.id))
  }
  for (const plan of kept) {
    const was = current.get(plan.id)!
    if (was.start === plan.start && was.end === plan.end && was.status === plan.status) continue
    await tx
      .update(span)
      .set({ startOffset: plan.start, endOffset: plan.end, status: plan.status })
      .where(eq(span.id, plan.id))
  }
}

// Parked ranges start here, past any text an argument can hold, so they never meet a real range. Ids stay well inside int4.
const PARK_BASE = 2_000_000_000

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

/** A span as a bookmark shows it: the passage it covers, with its quote and status. */
export type PassageRecord = { id: number; start: number; end: number; quote: string; status: SpanStatus }

/**
 * The spans the owner has linked to one bookmark, in offset order. A span or link of another owner is left out,
 * so a bookmark never shows a passage the owner did not link.
 */
export async function passagesFor(db: Database, ownerId: number, bookmarkId: number): Promise<PassageRecord[]> {
  const rows = await db
    .select({ id: span.id, start: span.startOffset, end: span.endOffset, quote: span.quote, status: span.status })
    .from(spanLink)
    .innerJoin(span, eq(span.id, spanLink.spanId))
    .where(and(eq(spanLink.bookmarkId, bookmarkId), eq(spanLink.ownerId, ownerId), eq(span.ownerId, ownerId)))
    .orderBy(asc(span.startOffset), asc(span.id))
  return rows.map((r) => ({ ...r, status: r.status as SpanStatus }))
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
