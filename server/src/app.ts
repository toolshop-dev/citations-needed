import express from 'express'
import { basicAuth } from './auth.ts'
import type { AuthUser } from './config.ts'
import type { Database } from './db/client.ts'
import { createPipelineRouter, type PipelineServices } from './pipeline/routes.ts'

export type AppOptions = {
  users: AuthUser[]
  webDistDir: string
  ping: () => Promise<unknown>
  // The pipeline routes are mounted under /api only when both are given.
  db?: Database
  pipeline?: PipelineServices
}

export function createApp({ users, webDistDir, ping, db, pipeline }: AppOptions) {
  const app = express()
  app.use(basicAuth(users))
  app.get('/api/health', async (_req, res) => {
    try {
      await ping()
      res.json({ status: 'ok', database: 'ok' })
    } catch {
      res.status(503).json({ status: 'error', database: 'error' })
    }
  })
  if (db && pipeline) app.use('/api', createPipelineRouter({ db, pipeline }))
  app.use(express.static(webDistDir))
  return app
}
