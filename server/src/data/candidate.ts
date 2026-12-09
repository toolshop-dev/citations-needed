import { and, eq } from 'drizzle-orm'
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
    // The work table allows one row per DOI per owner. A record whose DOI is already taken, by another
    // record in this run or by an earlier work of this owner under a different OpenAlex id, is stored without the DOI.
    const dois = new Set<string>()
    for (const candidate of reading.candidates) {
      const doi = candidate.doi && !dois.has(candidate.doi) ? await freeDoi(tx, ownerId, candidate) : null
      if (doi) dois.add(doi)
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
