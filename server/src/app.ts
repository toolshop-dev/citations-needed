import express from 'express'
import { basicAuth } from './auth.ts'
import type { AuthUser } from './config.ts'
import type { Database } from './db/client.ts'
import { createArgumentsRouter } from './arguments/routes.ts'
import { createPipelineRouter, type PipelineServices } from './pipeline/routes.ts'
import { createSettingsRouter } from './settings/routes.ts'

export type AppOptions = {
  users: AuthUser[]
  webDistDir: string
  ping: () => Promise<unknown>
  // The arguments routes are mounted under /api when the database is given. The pipeline routes need both.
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
  if (db) app.use('/api', createArgumentsRouter({ db }))
  if (db && pipeline) app.use('/api', createSettingsRouter({ db, defaults: pipeline.config }))
  if (db && pipeline) app.use('/api', createPipelineRouter({ db, pipeline }))
  app.use(express.static(webDistDir))
  return app
}
