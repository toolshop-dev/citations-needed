// The settings routes: the model and effort each pipeline stage uses for the signed-in owner.
// Each route checks the DB user first, so a request without credentials never reaches the data layer.
import express, { type NextFunction, type Request, type Response, type Router } from 'express'
import { NotFoundError } from '../data/errors.ts'
import { isStage, parseStageChoice, saveStageChoice, stageConfigFor } from '../data/settings.ts'
import { requireOwner } from '../auth.ts'
import type { Database } from '../db/client.ts'
import type { PipelineConfig } from '../pipeline/config.ts'
import { OFFERED_MODELS } from '../pipeline/provider.ts'

export function createSettingsRouter({ db, defaults }: { db: Database; defaults: PipelineConfig }): Router {
  const router = express.Router()

  // The gate in app.ts resolves the owner once per request; this checks that it was set.
  const owner = requireOwner

  router.get('/settings', owner, async (_req, res) => {
    try {
      const stages = await stageConfigFor(db, res.locals.ownerId as number, defaults)
      res.json({ stages, models: [...OFFERED_MODELS] })
    } catch {
      res.status(500).json({ error: 'internal error' })
    }
  })

  router.put('/settings/:stage', owner, express.json(), async (req, res) => {
    const stage = req.params.stage
    if (!isStage(stage)) {
      res.status(400).json({ error: 'stage must be structure, plan or select' })
      return
    }
    const choice = parseStageChoice(req.body)
    if (!choice) {
      res.status(400).json({ error: 'model must be one of the offered models, and effort low, medium or high' })
      return
    }
    try {
      await saveStageChoice(db, res.locals.ownerId as number, stage, choice)
      res.json(choice)
    } catch (error) {
      if (error instanceof NotFoundError) return res.status(404).json({ error: 'not found' })
      res.status(500).json({ error: 'internal error' })
    }
  })

  // A body that is not JSON, or too large, is the client's error. Its text is not sent back.
  router.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if ((error as { status?: unknown }).status === 400) return res.status(400).json({ error: 'invalid JSON' })
    if ((error as { status?: unknown }).status === 413) return res.status(413).json({ error: 'payload too large' })
    res.status(500).json({ error: 'internal error' })
  })

  return router
}
