import { and, asc, desc, eq, sql } from 'drizzle-orm'
import { type Database, queryRows } from '../db/client.ts'
import { bookmark, bookmarkNote, claim, run, runCandidate, workLink } from '../db/schema.ts'
import type { Candidate } from '../pipeline/find-reading.ts'
import { NotFoundError } from './errors.ts'

/**
 * Creates a bookmark only when the run and the work belong to this owner; otherwise throws NotFoundError.
 * The snapshot is stored as given, so it survives later edits or deletion of the run and claim.
 */
export async function createBookmark(
  db: Database,
  ownerId: number,
  runId: number,
  workId: number,
  snapshot: unknown,
): Promise<number> {
  const rows = await queryRows<{ id: number }>(db, sql`
    INSERT INTO bookmark (owner_id, run_id, work_id, snapshot_json)
    SELECT ${ownerId}::integer, r.id, w.id, ${JSON.stringify(snapshot)}::jsonb FROM run r
    JOIN work w ON w.owner_id = ${ownerId}::integer AND w.id = ${workId}::integer
    WHERE r.id = ${runId}::integer AND r.owner_id = ${ownerId}::integer
    RETURNING id`)
  if (rows.length === 0) throw new NotFoundError()
  return rows[0].id
}

/** A model and effort one stage used, as the run recorded them. */
export type StageUse = { model: string; effort: string } | null

/**
 * How a bookmark was found, copied when it is saved so later edits to the argument, claim or runs do not
 * change it. A null subClaims means the run was saved before sub-claims were recorded.
 */
export type BookmarkProvenance = {
  why: string
  claimPath: string[]
  evidence: string | null
  recency: string | null
  gapNote: string
  subClaims: string[] | null
  queries: string[]
  candidates: Array<{ id: string; title: string; openalexId: string; chosen: boolean }>
  models: { plan: StageUse; select: StageUse }
  argumentText: string
  savedAt: string
}

/**
 * What a bookmark keeps from its work and its claim, copied when it is saved. type is the work's label (for example
 * "Journal article") and citations its OpenAlex count. Both are null when the work had none, and a bookmark saved
 * before they were kept has no key for either; readers treat the two alike.
 */
export type BookmarkSnapshot = {
  title: string
  url: string
  authors: string
  year: string
  venue: string
  type: string | null
  citations: number | null
  access: string
  abstract: string
  doi: string | null
  openalexId: string
  claimText: string
  argumentTitle: string
  provenance: BookmarkProvenance
}

type SavedFind = {
  workId: number
  candidate: Candidate
  reason: string | null
  claimId: number
  claimText: string
  evidence: string | null
  recency: string | null
  gapNote: string | null
  argumentTitle: string
  argumentText: string
  queries: string[]
  subClaims: string[] | null
  planModel: string | null
  planEffort: string | null
  selectModel: string | null
  selectEffort: string | null
}

// The claim's own text, as the one entry of its claim path. Claims are one level, so there is no ancestor to add.
async function claimPathTexts(db: Database, claimId: number): Promise<string[]> {
  const rows = await queryRows<{ text: string }>(db, sql`
    SELECT text FROM claim WHERE id = ${claimId}::integer`)
  return rows.map((r) => r.text)
}

/**
 * Bookmarks a candidate that a saved run surfaced. The snapshot is built here from the run's candidate, so the
 * client never supplies its text. The candidate is matched by the OpenAlex id in its saved snapshot, because
 * the work row may hold another OpenAlex id that shares the DOI. Each candidate of a run has its own bookmark,
 * even when candidates share a DOI and so share a work; posting the same candidate again returns the existing
 * bookmark's id. The bookmark is linked to its work. Throws NotFoundError when the run is not this owner's, or
 * the run did not surface the candidate.
 */
export function createBookmarkForCandidate(
  db: Database,
  ownerId: number,
  runId: number,
  openalexId: string,
): Promise<number> {
  return db.transaction(async (tx) => {
    const [found] = await queryRows<SavedFind>(tx, sql`
    SELECT rc.work_id AS "workId", rc.snapshot_json AS candidate, rc.reason AS reason,
      c.id AS "claimId", c.text AS "claimText", c.evidence AS evidence, c.recency AS recency, c.note AS "gapNote",
      a.title AS "argumentTitle", a.text AS "argumentText",
      r.queries_json AS queries, r.sub_claims_json AS "subClaims",
      r.plan_model AS "planModel", r.plan_effort AS "planEffort", r.select_model AS "selectModel", r.select_effort AS "selectEffort"
    FROM run_candidate rc
    JOIN run r ON r.id = rc.run_id AND r.owner_id = rc.owner_id
    JOIN claim c ON c.id = r.claim_id AND c.owner_id = rc.owner_id
    JOIN argument a ON a.id = c.argument_id AND a.owner_id = rc.owner_id
    WHERE rc.run_id = ${runId}::integer AND rc.owner_id = ${ownerId}::integer
      AND rc.snapshot_json->>'openalexId' = ${openalexId}
    ORDER BY rc.id
    LIMIT 1`)
    if (!found) throw new NotFoundError()

    const seen = await tx
      .select({ key: runCandidate.candidateKey, selected: runCandidate.selected, snapshot: runCandidate.snapshotJson })
      .from(runCandidate)
      .where(and(eq(runCandidate.runId, runId), eq(runCandidate.ownerId, ownerId)))
      .orderBy(asc(runCandidate.id))

    const c = found.candidate
    const snapshot: BookmarkSnapshot = {
      title: c.title,
      url: c.url,
      authors: c.authors,
      year: c.year,
      venue: c.venue,
      // Runs saved before the type was captured hold '' for it, which is kept as no type.
      type: c.type || null,
      citations: typeof c.citations === 'number' ? c.citations : null,
      access: c.accessLabel,
      abstract: c.abstract,
      doi: c.doi || null,
      openalexId: c.openalexId,
      claimText: found.claimText,
      argumentTitle: found.argumentTitle,
      provenance: {
        why: found.reason ?? '',
        claimPath: await claimPathTexts(tx, found.claimId),
        evidence: found.evidence,
        recency: found.recency,
        gapNote: found.gapNote ?? '',
        subClaims: found.subClaims,
        queries: found.queries,
        candidates: seen.map((s) => {
          const item = s.snapshot as Candidate
          return { id: s.key, title: item.title, openalexId: item.openalexId, chosen: s.selected }
        }),
        models: {
          plan: found.planModel === null || found.planEffort === null ? null : { model: found.planModel, effort: found.planEffort },
          select: found.selectModel === null || found.selectEffort === null ? null : { model: found.selectModel, effort: found.selectEffort },
        },
        argumentText: found.argumentText,
        savedAt: new Date().toISOString(),
      },
    }
    const inserted = await queryRows<{ id: number }>(tx, sql`
      INSERT INTO bookmark (owner_id, run_id, work_id, snapshot_json)
      SELECT ${ownerId}::integer, ${runId}::integer, ${found.workId}::integer, ${JSON.stringify(snapshot)}::jsonb
      WHERE NOT EXISTS (
        SELECT 1 FROM bookmark b
        WHERE b.owner_id = ${ownerId}::integer AND b.run_id = ${runId}::integer
          AND b.snapshot_json->>'openalexId' = ${c.openalexId})
      RETURNING id`)
    const bookmarkId = inserted.length > 0 ? inserted[0].id : await existingBookmarkId(tx, ownerId, runId, c.openalexId)
    await tx.insert(workLink).values({ ownerId, workId: found.workId, bookmarkId }).onConflictDoNothing()
    return bookmarkId
  })
}

// The bookmark of this run's candidate with this OpenAlex id, saved earlier.
async function existingBookmarkId(db: Database, ownerId: number, runId: number, openalexId: string): Promise<number> {
  const [existing] = await queryRows<{ id: number }>(db, sql`
    SELECT id FROM bookmark
    WHERE owner_id = ${ownerId}::integer AND run_id = ${runId}::integer
      AND snapshot_json->>'openalexId' = ${openalexId}
    ORDER BY id LIMIT 1`)
  return existing.id
}

/** Deletes the owner's bookmark. Throws NotFoundError, and deletes nothing, when it is not theirs. */
export async function deleteBookmark(db: Database, ownerId: number, id: number): Promise<void> {
  const deleted = await db
    .delete(bookmark)
    .where(and(eq(bookmark.id, id), eq(bookmark.ownerId, ownerId)))
    .returning({ id: bookmark.id })
  if (deleted.length === 0) throw new NotFoundError()
}

export const NOTE_MAX_CHARS = 2000

/** Adds a note to the owner's bookmark and returns its id. Throws NotFoundError when the bookmark is not theirs. */
export async function addBookmarkNote(db: Database, ownerId: number, bookmarkId: number, text: string): Promise<number> {
  const rows = await queryRows<{ id: number }>(db, sql`
    INSERT INTO bookmark_note (owner_id, bookmark_id, text)
    SELECT ${ownerId}::integer, b.id, ${text}::text FROM bookmark b
    WHERE b.id = ${bookmarkId}::integer AND b.owner_id = ${ownerId}::integer
    RETURNING id`)
  if (rows.length === 0) throw new NotFoundError()
  return rows[0].id
}

/** Deletes one note of the owner's bookmark. Throws NotFoundError, and deletes nothing, when it is not theirs. */
export async function deleteBookmarkNote(db: Database, ownerId: number, bookmarkId: number, noteId: number): Promise<void> {
  const deleted = await db
    .delete(bookmarkNote)
    .where(and(eq(bookmarkNote.id, noteId), eq(bookmarkNote.bookmarkId, bookmarkId), eq(bookmarkNote.ownerId, ownerId)))
    .returning({ id: bookmarkNote.id })
  if (deleted.length === 0) throw new NotFoundError()
}

/** The bookmark's notes, newest first. The caller has already checked that the bookmark is the owner's. */
export function listBookmarkNotes(db: Database, ownerId: number, bookmarkId: number) {
  return db
    .select({ id: bookmarkNote.id, text: bookmarkNote.text, savedAt: bookmarkNote.savedAt })
    .from(bookmarkNote)
    .where(and(eq(bookmarkNote.ownerId, ownerId), eq(bookmarkNote.bookmarkId, bookmarkId)))
    .orderBy(desc(bookmarkNote.savedAt), desc(bookmarkNote.id))
}

/** Every note on the owner's bookmarks, newest first, keyed by bookmark id. A bookmark with no notes has no entry. */
export async function notesByBookmark(db: Database, ownerId: number) {
  const rows = await db
    .select({ bookmarkId: bookmarkNote.bookmarkId, text: bookmarkNote.text, savedAt: bookmarkNote.savedAt })
    .from(bookmarkNote)
    .where(eq(bookmarkNote.ownerId, ownerId))
    .orderBy(desc(bookmarkNote.savedAt), desc(bookmarkNote.id))
  const byBookmark = new Map<number, Array<{ text: string; savedAt: Date }>>()
  for (const { bookmarkId, ...note } of rows) {
    const notes = byBookmark.get(bookmarkId)
    if (notes) notes.push(note)
    else byBookmark.set(bookmarkId, [note])
  }
  return byBookmark
}

export const BOOKMARK_STATUSES = ['to_read', 'read', 'used', 'rejected'] as const
export type BookmarkStatus = (typeof BOOKMARK_STATUSES)[number]

export function isBookmarkStatus(value: unknown): value is BookmarkStatus {
  return typeof value === 'string' && (BOOKMARK_STATUSES as readonly string[]).includes(value)
}

/** Sets the owner's bookmark status. Throws NotFoundError, and changes nothing, when the bookmark is not theirs. */
export async function setBookmarkStatus(db: Database, ownerId: number, id: number, status: BookmarkStatus): Promise<void> {
  const updated = await db
    .update(bookmark)
    .set({ status })
    .where(and(eq(bookmark.id, id), eq(bookmark.ownerId, ownerId)))
    .returning({ id: bookmark.id })
  if (updated.length === 0) throw new NotFoundError()
}

export type CrossReferences = {
  surfacedFor: Array<{ claimId: string; text: string; selected: boolean; current: boolean }>
  otherBookmarks: Array<{ id: number; claimText: string }>
}

/**
 * Where else the bookmark's work and claim appear, for the owner. surfacedFor is every claim of the owner whose
 * run surfaced the work, with whether any such run selected it, and the bookmark's own claim marked current.
 * otherBookmarks are the owner's other bookmarks of the same work.
 */
export async function crossReferencesFor(
  db: Database,
  ownerId: number,
  found: { id: number; workId: number; runId: number | null },
): Promise<CrossReferences> {
  const [origin] = found.runId === null
    ? []
    : await db.select({ claimId: run.claimId }).from(run).where(and(eq(run.id, found.runId), eq(run.ownerId, ownerId)))
  const currentClaimId = origin?.claimId

  const claims = await queryRows<{ claimId: number; text: string; selected: boolean }>(db, sql`
    SELECT c.id AS "claimId", c.text AS text, bool_or(rc.selected) AS selected
    FROM run_candidate rc
    JOIN run r ON r.id = rc.run_id AND r.owner_id = rc.owner_id
    JOIN claim c ON c.id = r.claim_id AND c.owner_id = rc.owner_id
    WHERE rc.owner_id = ${ownerId}::integer AND rc.work_id = ${found.workId}::integer
    GROUP BY c.id, c.text
    ORDER BY c.id`)

  const others = await db
    .select({ id: bookmark.id, snapshot: bookmark.snapshotJson })
    .from(bookmark)
    .where(and(eq(bookmark.ownerId, ownerId), eq(bookmark.workId, found.workId)))
    .orderBy(asc(bookmark.id))

  return {
    surfacedFor: claims.map((c) => ({
      claimId: String(c.claimId),
      text: c.text,
      selected: c.selected,
      current: c.claimId === currentClaimId,
    })),
    otherBookmarks: others
      .filter((b) => b.id !== found.id)
      .map((b) => ({ id: b.id, claimText: (b.snapshot as BookmarkSnapshot).claimText })),
  }
}

const bookmarkColumns = {
  id: bookmark.id,
  ownerId: bookmark.ownerId,
  runId: bookmark.runId,
  workId: bookmark.workId,
  snapshot: bookmark.snapshotJson,
  status: bookmark.status,
  createdAt: bookmark.createdAt,
}

export function listBookmarks(db: Database, ownerId: number) {
  return db
    .select(bookmarkColumns)
    .from(bookmark)
    .where(eq(bookmark.ownerId, ownerId))
    .orderBy(desc(bookmark.createdAt), desc(bookmark.id))
}

export async function getBookmark(db: Database, ownerId: number, id: number) {
  const [found] = await db
    .select(bookmarkColumns)
    .from(bookmark)
    .where(and(eq(bookmark.ownerId, ownerId), eq(bookmark.id, id)))
  return found
}

/**
 * The argument the bookmark was found in, through its run and claim. Null when the run has been deleted, because
 * the bookmark then no longer knows which argument it came from. Another owner's bookmark has none.
 */
export async function argumentIdOfBookmark(db: Database, ownerId: number, bookmarkId: number): Promise<number | null> {
  const [row] = await db
    .select({ argumentId: claim.argumentId })
    .from(bookmark)
    .innerJoin(run, and(eq(run.id, bookmark.runId), eq(run.ownerId, ownerId)))
    .innerJoin(claim, eq(claim.id, run.claimId))
    .where(and(eq(bookmark.id, bookmarkId), eq(bookmark.ownerId, ownerId)))
  return row?.argumentId ?? null
}
