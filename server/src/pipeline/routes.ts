// The pipeline's HTTP routes. Every request resolves its owner from the DB user first, so no model or
// OpenAlex call is made for an argument or claim the caller does not hold.
import express, { type Request, type Response, type Router } from 'express'
import { getArgument } from '../data/argument.ts'
import { storeReading, withAlsoSurfacedFor, type RunModels } from '../data/candidate.ts'
import { getClaim, listClaimsWithSubClaims, storeStructure } from '../data/claim.ts'
import { NotFoundError } from '../data/errors.ts'
import { stageConfigFor } from '../data/settings.ts'
import { requireOwner } from '../auth.ts'
import { errorFields, logger } from '../log.ts'
import { OpenAlexError } from '../openalex/client.ts'
import type { Database } from '../db/client.ts'
import type { Claim, Evidence, Recency } from './claims.ts'
import type { PipelineConfig } from './config.ts'
import { findReading, type ReadingStage, type Search } from './find-reading.ts'
import { EVIDENCE } from './prompts.ts'
import { stageCall, type ModelRegistry, type StageSettings } from './stage.ts'
import { runStructure } from './structure.ts'

export type PipelineServices = { config: PipelineConfig; registry: ModelRegistry; search: Search }

export const MAX_SUB_CLAIMS = 8
const MAX_ROW_ID = 2_147_483_647

// The runs in flight for each owner and claim, oldest first. Each run has its own token: it updates only its own
// entry and removes only that entry when it ends, so one run finishing never clears another run still searching.
// The progress reply is the newest run's stage. In memory only: a restart or another process shows no progress.
type RunProgress = { token: symbol; stage: ReadingStage }
const readingProgress = new Map<string, RunProgress[]>()
const progressKey = (ownerId: number, claimId: number) => `${ownerId}:${claimId}`

// Digits only: Number() would also read 1e2, 0x10 and 1.0 as ids.
function parseId(raw: string): number | undefined {
  if (!/^\d{1,10}$/.test(raw)) return undefined
  const id = Number(raw)
  return id >= 1 && id <= MAX_ROW_ID ? id : undefined
}

function ownerOf(res: Response): number {
  return res.locals.ownerId as number
}

function sendNotFound(res: Response) {
  res.status(404).json({ error: 'not found' })
}

// The body carries the stage name, the request ID (added by app.ts), and for an OpenAlex failure the service's
// message, which client.ts has already redacted and cut. The line carries the error's name and code, never its
// message: a message can quote user text (a driver error quotes the value it rejected). A model or OpenAlex failure
// is logged with its own status and message by the call that failed.
function sendFailure(res: Response, stage: string, error: unknown) {
  if (error instanceof NotFoundError) return sendNotFound(res)
  logger.error(`${stage} stage failed`, { stage, ...errorFields(error) })
  const serviceMessage = error instanceof OpenAlexError ? error.serviceMessage : undefined
  res.status(502).json({ error: `the ${stage} stage failed`, ...(serviceMessage !== undefined ? { serviceMessage } : {}) })
}

/** The claim's own fields as the pipeline and the argument view show them. */
export function toClaimFields(row: {
  id: number
  text: string
  evidence: string | null
  note: string | null
  recency: string | null
}): Omit<Claim, 'sub_claims'> {
  return {
    id: String(row.id),
    text: row.text,
    evidence: row.evidence !== null && Object.hasOwn(EVIDENCE, row.evidence) ? (row.evidence as Evidence) : 'none',
    note: row.note ?? '',
    recency: row.recency === 'recent' || row.recency === 'foundational' ? (row.recency as Recency) : 'either',
  }
}

/** The claim as the reading stage takes it: its fields and the sub-claim texts stored on it, at most 8. */
export function toClaim(row: Parameters<typeof toClaimFields>[0] & { subClaimTexts: string[] }): Claim {
  return { ...toClaimFields(row), sub_claims: row.subClaimTexts.slice(0, MAX_SUB_CLAIMS) }
}

// The stages' models and efforts for this run: the owner's saved choices, or the env defaults where none is saved.
// Every stage call goes through the owner's model cache; bypass skips the lookup and stores the fresh reply in its place.
async function settingsFor(db: Database, ownerId: number, pipeline: PipelineServices, bypass: boolean): Promise<StageSettings> {
  const config = await stageConfigFor(db, ownerId, pipeline.config)
  return { config, registry: pipeline.registry, cache: { db, ownerId, bypass } }
}

// The re-run switch: ?bypassCache=true on a pipeline route. Any other value leaves the cache in use.
function bypassRequested(req: Request): boolean {
  return req.query.bypassCache === 'true'
}

function modelsUsed(config: PipelineConfig): RunModels {
  return {
    planModel: config.plan.model,
    planEffort: config.plan.effort,
    selectModel: config.select.model,
    selectEffort: config.select.effort,
  }
}

/**
 * POST /arguments/:id/structure runs the structure stage on an argument and stores the claim tree.
 * POST /claims/:id/reading runs find reading for a claim and stores the run and its candidates.
 * Both take ?bypassCache=true to re-run the model calls instead of using the cache. Structure answers
 * { claims, stage } and reading answers the reading with its stages; the ids are the stored row ids, as strings.
 */
export function createPipelineRouter({ db, pipeline }: { db: Database; pipeline: PipelineServices }): Router {
  const router = express.Router()

  router.use(requireOwner)

  router.post('/arguments/:id/structure', async (req, res) => {
    const argumentId = parseId(req.params.id)
    if (argumentId === undefined) return sendNotFound(res)
    try {
      const ownerId = ownerOf(res)
      const found = await getArgument(db, ownerId, argumentId)
      if (!found) return sendNotFound(res)
      const bypass = bypassRequested(req)
      // An argument keeps one claim tree. A bypass would store a second one, so it is refused before any model call.
      const existing = await listClaimsWithSubClaims(db, ownerId, argumentId)
      if (bypass && existing.length > 0) return res.status(409).json({ error: 'argument already has claims' })
      const settings = await settingsFor(db, ownerId, pipeline, bypass)
      const { claims, source } = await runStructure(found.text, { call: stageCall('structure', settings) })
      // A repeat answers with the stored tree and stores nothing: the model reply is used only through the cache.
      if (existing.length > 0) {
        return res.json({ claims: existing.map((row) => toClaim(row)), stage: source })
      }
      // The tree, the re-found spans and this run's stage source are stored together: a span whose passage moved is kept, one whose passage changed is marked lost.
      // The source is saved only with a new tree, so it always describes the stored claims.
      const stored = await storeStructure(db, ownerId, argumentId, found.text, claims, source)
      res.json({ claims: claims.map((c) => ({ ...c, id: String(stored.get(c.id)) })), stage: source })
    } catch (error) {
      sendFailure(res, 'structure', error)
    }
  })

  router.post('/claims/:id/reading', async (req, res) => {
    const claimId = parseId(req.params.id)
    if (claimId === undefined) return sendNotFound(res)
    try {
      const ownerId = ownerOf(res)
      const row = await getClaim(db, ownerId, claimId)
      if (!row) return sendNotFound(res)
      const claim = toClaim(row)
      const settings = await settingsFor(db, ownerId, pipeline, bypassRequested(req))
      const key = progressKey(ownerId, claimId)
      const run: RunProgress = { token: Symbol('reading run'), stage: 'planning' }
      readingProgress.set(key, [...(readingProgress.get(key) ?? []), run])
      let reading: Awaited<ReturnType<typeof findReading>>
      try {
        reading = await findReading(claim, {
          plan: stageCall('plan', settings),
          select: stageCall('select', settings),
          search: pipeline.search,
          onStage: (stage) => {
            run.stage = stage
          },
        })
      } finally {
        const others = (readingProgress.get(key) ?? []).filter((entry) => entry.token !== run.token)
        if (others.length > 0) readingProgress.set(key, others)
        else readingProgress.delete(key)
      }
      const runId = await storeReading(db, ownerId, claimId, reading, modelsUsed(settings.config), claim.sub_claims)
      const selected = await withAlsoSurfacedFor(db, ownerId, claimId, reading.selected)
      res.json({ runId, ...reading, selected })
    } catch (error) {
      sendFailure(res, 'reading', error)
    }
  })

  // The stage a running reading for this claim is in, or null when none is running. Owner-scoped like the reading route.
  router.get('/claims/:id/reading/progress', async (req, res) => {
    const claimId = parseId(req.params.id)
    if (claimId === undefined) return sendNotFound(res)
    try {
      const ownerId = ownerOf(res)
      const row = await getClaim(db, ownerId, claimId)
      if (!row) return sendNotFound(res)
      const runs = readingProgress.get(progressKey(ownerId, claimId)) ?? []
      res.json({ stage: runs.length > 0 ? runs[runs.length - 1].stage : null })
    } catch (error) {
      sendFailure(res, 'reading progress', error)
    }
  })

  return router
}
