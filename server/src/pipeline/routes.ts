// The pipeline's HTTP routes. Every request resolves its owner from the DB user first, so no model or
// OpenAlex call is made for an argument or claim the caller does not hold.
import express, { type Response, type Router } from 'express'
import { getArgument } from '../data/argument.ts'
import { storeReading, withAlsoSurfacedFor, type RunModels } from '../data/candidate.ts'
import { getClaim, storeClaimTree } from '../data/claim.ts'
import { NotFoundError } from '../data/errors.ts'
import { relocateSpans } from '../data/span.ts'
import { stageConfigFor } from '../data/settings.ts'
import { basicAuth as verifyBasicAuth } from '../data/users.ts'
import type { Database } from '../db/client.ts'
import type { Claim, Evidence, Recency } from './claims.ts'
import type { PipelineConfig } from './config.ts'
import { findReading, type Search } from './find-reading.ts'
import { EVIDENCE } from './prompts.ts'
import { stageCall, type ModelRegistry, type StageSettings } from './stage.ts'
import { runStructure } from './structure.ts'

export type PipelineServices = { config: PipelineConfig; registry: ModelRegistry; search: Search }

export const MAX_SUB_CLAIMS = 8
const MAX_ROW_ID = 2_147_483_647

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

// Only the stage name leaves the server. Provider and OpenAlex replies are logged by message, never sent back.
function sendFailure(res: Response, stage: string, error: unknown) {
  if (error instanceof NotFoundError) return sendNotFound(res)
  console.error(`${stage} stage failed: ${error instanceof Error ? error.message : String(error)}`)
  res.status(502).json({ error: `the ${stage} stage failed` })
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
async function settingsFor(db: Database, ownerId: number, pipeline: PipelineServices): Promise<StageSettings> {
  const config = await stageConfigFor(db, ownerId, pipeline.config)
  return { config, registry: pipeline.registry }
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
 * Both answer with the pipeline's own output; the ids are the stored row ids, as strings.
 */
export function createPipelineRouter({ db, pipeline }: { db: Database; pipeline: PipelineServices }): Router {
  const router = express.Router()

  router.use(async (req, res, next) => {
    const ownerId = await verifyBasicAuth(db, req.headers.authorization)
    if (ownerId === undefined) {
      res.setHeader('WWW-Authenticate', 'Basic realm="citations-needed"')
      res.status(401).end()
      return
    }
    res.locals.ownerId = ownerId
    next()
  })

  router.post('/arguments/:id/structure', async (req, res) => {
    const argumentId = parseId(req.params.id)
    if (argumentId === undefined) return sendNotFound(res)
    try {
      const ownerId = ownerOf(res)
      const found = await getArgument(db, ownerId, argumentId)
      if (!found) return sendNotFound(res)
      const settings = await settingsFor(db, ownerId, pipeline)
      const claims = await runStructure(found.text, { call: stageCall('structure', settings) })
      const stored = await storeClaimTree(db, ownerId, argumentId, claims)
      // Spans are re-found against the text the tree was built from, so a span whose passage moved is kept and one whose passage changed is marked lost.
      await relocateSpans(db, ownerId, argumentId, found.text)
      res.json(claims.map((c) => ({ ...c, id: String(stored.get(c.id)) })))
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
      const settings = await settingsFor(db, ownerId, pipeline)
      const reading = await findReading(claim, {
        plan: stageCall('plan', settings),
        select: stageCall('select', settings),
        search: pipeline.search,
      })
      const runId = await storeReading(db, ownerId, claimId, reading, modelsUsed(settings.config), claim.sub_claims)
      const selected = await withAlsoSurfacedFor(db, ownerId, claimId, reading.selected)
      res.json({ runId, ...reading, selected })
    } catch (error) {
      sendFailure(res, 'reading', error)
    }
  })

  return router
}
