import express from 'express'
import { basicAuth } from './auth.ts'
import type { AuthUser } from './config.ts'

export type AppOptions = {
  users: AuthUser[]
  webDistDir: string
  ping: () => Promise<unknown>
}

export function createApp({ users, webDistDir, ping }: AppOptions) {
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
  app.use(express.static(webDistDir))
  return app
}
