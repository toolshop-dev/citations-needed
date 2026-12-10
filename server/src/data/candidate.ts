import { and, asc, desc, eq, inArray, ne } from 'drizzle-orm'
import type { Database } from '../db/client.ts'
import { claim, run, runCandidate, work, workLink } from '../db/schema.ts'
import type { Candidate, Reading, ReadingStages } from '../pipeline/find-reading.ts'
import type { StageSource } from '../pipeline/stage.ts'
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
 * owner's. Returns the run id. subClaims are the sub-claim texts the run sent as context, stored as they were sent.
 * stages, when given, is where each model reply came from (cached or fresh), stored with the run.
 */
export function storeReading(
  db: Database,
  ownerId: number,
  claimId: number,
  reading: Reading & { stages?: ReadingStages },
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
        stageSourcesJson: reading.stages ?? null,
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

// One stage's source as the reading writes it: a boolean cached flag and the time string of the call.
function isStageSource(value: unknown): value is StageSource {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const source = value as Record<string, unknown>
  return typeof source.cached === 'boolean' && typeof source.calledAt === 'string'
}

/**
 * Checks the stored stage sources before they leave the server: plan must be a source, select a source or null
 * (no candidates). Anything else, including a run saved before stages were recorded, reads as null.
 */
export function parseStages(value: unknown): ReadingStages | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const stages = value as Record<string, unknown>
  if (!isStageSource(stages.plan)) return null
  if (stages.select !== null && !isStageSource(stages.select)) return null
  return { plan: stages.plan, select: stages.select }
}

// The stages are null for a run saved before they were recorded.
export type SavedReading = Omit<Reading, 'selected'> & { runId: number; selected: SelectedWithOrigins[]; stages: ReadingStages | null }

/**
 * The latest run saved for a claim the owner holds, rebuilt into the Reading shape: candidates in the
 * order they were stored, and the selected ones with their reasons. Undefined when the claim has no run.
 */
export async function latestReadingForClaim(db: Database, ownerId: number, claimId: number): Promise<SavedReading | undefined> {
  const [latest] = await db
    .select({ id: run.id, queries: run.queriesJson, fallback: run.fallbackJson, stages: run.stageSourcesJson })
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

  const selected = rows.flatMap((r) => (r.selected ? [{ item: r.snapshot as Candidate, why: r.reason ?? '' }] : []))
  return {
    runId: latest.id,
    queries: latest.queries as string[],
    candidates: rows.map((r) => r.snapshot as Candidate),
    selected: await withAlsoSurfacedFor(db, ownerId, claimId, selected),
    fallbackSearches: (latest.fallback ?? []) as string[],
    stages: parseStages(latest.stages),
  }
}

/** A reading's selected item, with the other claims of the owner whose runs surfaced the same work. */
export type SelectedWithOrigins = { item: Candidate; why: string; alsoSurfacedFor: string[] }

/**
 * Adds alsoSurfacedFor to each selected item of a reading: the texts of the owner's other claims whose runs
 * surfaced the same work (by OpenAlex id). The claim itself is left out. Empty when no other claim has it.
 */
export async function withAlsoSurfacedFor(
  db: Database,
  ownerId: number,
  claimId: number,
  selected: Array<{ item: Candidate; why: string }>,
): Promise<SelectedWithOrigins[]> {
  const ids = [...new Set(selected.map((s) => s.item.openalexId))]
  const rows = ids.length === 0
    ? []
    : await db
      .selectDistinct({ claimId: claim.id, openalexId: work.openalexId, text: claim.text })
      .from(runCandidate)
      .innerJoin(work, eq(work.id, runCandidate.workId))
      .innerJoin(run, eq(run.id, runCandidate.runId))
      .innerJoin(claim, eq(claim.id, run.claimId))
      .where(and(eq(runCandidate.ownerId, ownerId), ne(claim.id, claimId), inArray(work.openalexId, ids)))
      .orderBy(asc(claim.id))

  return selected.map((s) => ({
    ...s,
    alsoSurfacedFor: rows.filter((r) => r.openalexId === s.item.openalexId).map((r) => r.text),
  }))
}
