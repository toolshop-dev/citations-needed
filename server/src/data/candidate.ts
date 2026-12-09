import { and, eq } from 'drizzle-orm'
import type { Database } from '../db/client.ts'
import { claim, run, runCandidate } from '../db/schema.ts'
import type { Reading } from '../pipeline/find-reading.ts'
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
    // The work table allows one row per DOI per owner. Within one run, a second record with the same DOI is stored without it.
    const dois = new Set<string>()
    for (const candidate of reading.candidates) {
      const doi = candidate.doi && !dois.has(candidate.doi) ? candidate.doi : null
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
