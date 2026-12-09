import { and, asc, desc, eq } from 'drizzle-orm'
import type { Database } from '../db/client.ts'
import { claim, run, runCandidate, work } from '../db/schema.ts'
import type { Candidate, Reading } from '../pipeline/find-reading.ts'
import { NotFoundError } from './errors.ts'
import { upsertWork } from './work.ts'

// The candidate's DOI when no other work of this owner holds it, or when that work is this same record.
async function freeDoi(tx: Database, ownerId: number, candidate: Candidate): Promise<string | null> {
  if (!candidate.doi) return null
  const [holder] = await tx
    .select({ openalexId: work.openalexId })
    .from(work)
    .where(and(eq(work.ownerId, ownerId), eq(work.doi, candidate.doi)))
  return holder === undefined || holder.openalexId === candidate.openalexId ? candidate.doi : null
}

export type RunModels = {
  planModel: string
  planEffort: string
  selectModel: string
  selectEffort: string
}

/**
 * Stores one find-reading result for a claim: the run (queries, fallback searches and the models
 * used), a work row for each candidate, and a run_candidate row for each candidate with its
 * selection and reason. All in one transaction. Throws NotFoundError when the claim is not this
 * owner's. Returns the run id. subClaims are the sub-claim texts the run sent as context, stored as they were sent.
 */
export function storeReading(
  db: Database,
  ownerId: number,
  claimId: number,
  reading: Reading,
  models: RunModels,
  subClaims: string[] = [],
): Promise<number> {
  return db.transaction(async (tx) => {
    const [owned] = await tx
      .select({ id: claim.id })
      .from(claim)
      .where(and(eq(claim.id, claimId), eq(claim.ownerId, ownerId)))
    if (!owned) throw new NotFoundError()

    const [created] = await tx
      .insert(run)
      .values({
        ownerId,
        claimId,
        planModel: models.planModel,
        planEffort: models.planEffort,
        selectModel: models.selectModel,
        selectEffort: models.selectEffort,
        queriesJson: reading.queries,
        fallbackJson: reading.fallbackSearches,
        subClaimsJson: subClaims,
      })
      .returning({ id: run.id })

    const reasonById = new Map(reading.selected.map((s) => [s.item.id, s.why]))
    // The work table allows one row per DOI per owner. A record whose DOI another work of this owner holds
    // is stored without it. Writes inside the transaction are visible to later checks, so a DOI taken earlier
    // in this run is seen too.
    for (const candidate of reading.candidates) {
      const doi = await freeDoi(tx, ownerId, candidate)
      const workId = await upsertWork(tx, ownerId, candidate.openalexId, doi, candidate.title)
      const reason = reasonById.get(candidate.id)
      await tx.insert(runCandidate).values({
        ownerId,
        runId: created.id,
        candidateKey: candidate.id,
        workId,
        selected: reason !== undefined,
        reason: reason ?? null,
        snapshotJson: candidate,
      })
    }
    return created.id
  })
}

export type SavedReading = Reading & { runId: number }

/**
 * The latest run saved for a claim the owner holds, rebuilt into the Reading shape: candidates in the
 * order they were stored, and the selected ones with their reasons. Undefined when the claim has no run.
 */
export async function latestReadingForClaim(db: Database, ownerId: number, claimId: number): Promise<SavedReading | undefined> {
  const [latest] = await db
    .select({ id: run.id, queries: run.queriesJson, fallback: run.fallbackJson })
    .from(run)
    .where(and(eq(run.claimId, claimId), eq(run.ownerId, ownerId)))
    .orderBy(desc(run.id))
    .limit(1)
  if (!latest) return undefined

  const rows = await db
    .select({ selected: runCandidate.selected, reason: runCandidate.reason, snapshot: runCandidate.snapshotJson })
    .from(runCandidate)
    .where(and(eq(runCandidate.runId, latest.id), eq(runCandidate.ownerId, ownerId)))
    .orderBy(asc(runCandidate.id))

  return {
    runId: latest.id,
    queries: latest.queries as string[],
    candidates: rows.map((r) => r.snapshot as Candidate),
    selected: rows.flatMap((r) => (r.selected ? [{ item: r.snapshot as Candidate, why: r.reason ?? '' }] : [])),
    fallbackSearches: (latest.fallback ?? []) as string[],
  }
}
