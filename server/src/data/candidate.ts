import { and, asc, desc, eq } from 'drizzle-orm'
import type { Database } from '../db/client.ts'
import { claim, run, runCandidate, workLink } from '../db/schema.ts'
import type { Candidate, Reading } from '../pipeline/find-reading.ts'
import { NotFoundError } from './errors.ts'
import { upsertWork } from './work.ts'

export type RunModels = {
  planModel: string
  planEffort: string
  selectModel: string
  selectEffort: string
}

/**
 * Stores one find-reading result for a claim: the run (queries, fallback searches and the models
 * used), a work row for each candidate (one work per DOI or OpenAlex id, see upsertWork), a run_candidate
 * row for each candidate with its selection and reason, and a work_link from the claim to each work.
 * All in one transaction. Throws NotFoundError when the claim is not this
 * owner's. Returns the run id.
 */
export function storeReading(db: Database, ownerId: number, claimId: number, reading: Reading, models: RunModels): Promise<number> {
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
      })
      .returning({ id: run.id })

    const reasonById = new Map(reading.selected.map((s) => [s.item.id, s.why]))
    for (const candidate of reading.candidates) {
      const workId = await upsertWork(tx, ownerId, candidate.openalexId, candidate.doi || null, candidate.title)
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
      // The claim links to every work its reading returned; a re-run for the same claim adds no second link.
      await tx.insert(workLink).values({ ownerId, workId, claimId }).onConflictDoNothing()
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
