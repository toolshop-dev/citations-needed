import { randomUUID } from 'node:crypto'
import path from 'node:path'
import express from 'express'
import { createOwnerResolver } from './auth.ts'
import { createAuthRouter } from './auth-routes.ts'
import { createArgumentsRouter } from './arguments/routes.ts'
import type { Database } from './db/client.ts'
import { createPipelineRouter, type PipelineServices } from './pipeline/routes.ts'
import { createSettingsRouter } from './settings/routes.ts'
import { errorFields, logger, withRequestId } from './log.ts'
import type { SessionService } from './session.ts'

export type AppOptions = {
  session: SessionService
  // Staging only. When set, GET /api/build returns the commit the image was built from, and nothing else. Unset
  // (the default), the route does not exist.
  buildInfo?: { sha: string }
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

// A caller's X-Request-Id is reused only when it is short and plain; anything else gets a fresh ID. The ID is
// echoed for tracing and never trusted for anything else.
const ACCEPTED_REQUEST_ID = /^[A-Za-z0-9_-]{1,64}$/

// The reset pages are reached with no session (a user who forgot the password has none), so the app shell is served
// for them before the session gate. web/vite.config.ts lists the same paths for the dev shell; a test pins the two.
export const RESET_PAGE_PATHS = ['/forgot-password', '/check-your-email', '/set-password'] as const

export function createApp({ session, secureCookie, appOrigin, webDistDir, ping, db, pipeline, buildInfo }: AppOptions) {
  const app = express()

  // First in the chain, so the sign-in routes and the session gate below are covered too. Every log line written
  // while the request is handled carries this ID (see log.ts), and every JSON error body carries it as requestId.
  app.use((req, res, next) => {
    const incoming = req.get('x-request-id')
    const requestId = incoming && ACCEPTED_REQUEST_ID.test(incoming) ? incoming : randomUUID()
    res.setHeader('X-Request-Id', requestId)
    res.locals.requestId = requestId
    const startedAt = Date.now()
    const sendJson = res.json.bind(res) as (body: unknown) => express.Response
    res.json = ((body: unknown) => {
      const failed = res.statusCode >= 400 && typeof body === 'object' && body !== null && !Array.isArray(body)
      return sendJson(failed ? { ...body, requestId } : body)
    }) as typeof res.json
    res.on('finish', () =>
      withRequestId(requestId, () =>
        logger.info('request completed', { method: req.method, path: req.path, status: res.statusCode, durationMs: Date.now() - startedAt }),
      ),
    )
    withRequestId(requestId, () => {
      logger.debug('request started', { method: req.method, path: req.path })
      next()
    })
  })

  app.use(createAuthRouter({ session, secureCookie, appOrigin }))
  app.get([...RESET_PAGE_PATHS], (_req, res) => {
    res.sendFile(path.resolve(webDistDir, 'index.html'))
  })
  // The built bundle is public, and a signed-out reset page needs it to mount. index: false keeps `/` behind the gate;
  // a path that is not a file falls through to the gate below.
  app.use(express.static(webDistDir, { index: false }))

  // The sign-in page is the web shell at /login, so it and its static assets are served before the session gate.
  // index: false keeps the gate in charge of `/`, which still goes to /login without a session.
  app.get('/login', (_req, res) => {
    res.sendFile(path.join(webDistDir, 'index.html'))
  })
  app.use(express.static(webDistDir, { index: false }))

  // Registered before the session gate, so a deploy can be checked by fetching it with no sign-in. Off unless the
  // host sets EXPOSE_BUILD_INFO. It returns the commit SHA only.
  if (buildInfo) {
    app.get('/api/build', (_req, res) => {
      res.json({ sha: buildInfo.sha })
    })
  }

  // The one place a request gets its owner. Without a session, an API request gets 401 and any other
  // request (the app shell included) goes to the sign-in page.
  const ownerOf = createOwnerResolver(db, session, secureCookie)
  app.use(async (req, res, next) => {
    let ownerId: number | undefined
    try {
      ownerId = await ownerOf(req, res)
    } catch (error) {
      logger.error('session check failed', { service: 'workos', operation: 'session.check', ...errorFields(error) })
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
