import express from 'express'
import { createOwnerResolver } from './auth.ts'
import { AccountError } from './data/users.ts'
import { createAuthRouter } from './auth-routes.ts'
import { createArgumentsRouter } from './arguments/routes.ts'
import type { Database } from './db/client.ts'
import { createPipelineRouter, type PipelineServices } from './pipeline/routes.ts'
import { createSettingsRouter } from './settings/routes.ts'
import type { SessionService } from './session.ts'

export type AppOptions = {
  session: SessionService
  // True when the app is served over https: the session cookie then carries the Secure flag.
  secureCookie: boolean
  // The origin the browser uses for the app, for the post-logout landing page.
  appOrigin: string
  webDistDir: string
  ping: () => Promise<unknown>
  db: Database
  // The pipeline routes need the pipeline services; the settings routes read its defaults.
  pipeline?: PipelineServices
}

export function createApp({ session, secureCookie, appOrigin, webDistDir, ping, db, pipeline }: AppOptions) {
  const app = express()
  app.use(createAuthRouter({ session, secureCookie, appOrigin }))

  // The one place a request gets its owner. Without a session, an API request gets 401 and any other
  // request (the app shell included) goes to the sign-in page.
  const ownerOf = createOwnerResolver(db, session, secureCookie)
  app.use(async (req, res, next) => {
    let ownerId: number | undefined
    try {
      ownerId = await ownerOf(req, res)
    } catch (error) {
      // A valid session that cannot be linked to an owner is refused with a message: sending it to
      // sign-in again would return it here at once. Any other failure is a server error.
      if (error instanceof AccountError) {
        res.status(403).type('text/plain').send('This account is not linked to an owner. Ask the owner to check the account.')
        return
      }
      console.error(`session check failed: ${error instanceof Error ? error.name : 'non-error'}`)
      res.status(503).end()
      return
    }
    if (ownerId === undefined) {
      if (req.path.startsWith('/api/')) {
        res.status(401).end()
        return
      }
      res.redirect('/login')
      return
    }
    res.locals.ownerId = ownerId
    next()
  })

  app.get('/api/health', async (_req, res) => {
    try {
      await ping()
      res.json({ status: 'ok', database: 'ok' })
    } catch {
      res.status(503).json({ status: 'error', database: 'error' })
    }
  })
  app.get('/api/session', (_req, res) => {
    res.json({ status: 'ok' })
  })
  app.use('/api', createArgumentsRouter({ db }))
  if (pipeline) app.use('/api', createSettingsRouter({ db, defaults: pipeline.config }))
  if (pipeline) app.use('/api', createPipelineRouter({ db, pipeline }))
  app.use(express.static(webDistDir))
  return app
}
