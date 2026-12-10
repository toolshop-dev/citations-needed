// The sign-in routes: /login sends the browser to AuthKit, /callback takes the code back and sets the
// session cookie, and POST /logout ends the session. They are mounted before the session gate.
import express, { type Router } from 'express'
import { clearSessionCookie, readCookie, sessionCookie } from './auth.ts'
import { errorFields, logger } from './log.ts'
import { SESSION_COOKIE, type SessionService } from './session.ts'

export function createAuthRouter({ session, secureCookie, appOrigin }: { session: SessionService; secureCookie: boolean; appOrigin: string }): Router {
  const router = express.Router()

  router.get('/login', (_req, res) => {
    res.redirect(session.loginUrl())
  })

  router.get('/callback', async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : ''
    if (!code) {
      res.status(400).type('text/plain').send('missing code')
      return
    }
    try {
      const { sealedSession } = await session.completeLogin(code)
      res.appendHeader('Set-Cookie', sessionCookie(sealedSession, secureCookie))
      res.redirect('/')
    } catch (error) {
      // The SDK's message can repeat the code, which is a one-time credential from the URL. Only the
      // operation and the status and code the SDK gives are logged.
      logger.error('sign-in failed', { service: 'workos', operation: 'authenticateWithCode', ...errorFields(error) })
      res.redirect('/login')
    }
  })

  // POST, with SameSite=Lax on the cookie: a cross-site form cannot send the session to this route.
  router.post('/logout', async (req, res) => {
    const sealed = readCookie(req.headers.cookie, SESSION_COOKIE)
    res.appendHeader('Set-Cookie', clearSessionCookie(secureCookie))
    let target: string | undefined
    try {
      target = await session.logoutUrl(sealed, `${appOrigin}/login`)
    } catch (error) {
      // The request still ends the local session and goes to /login; only the WorkOS end-session step is lost.
      logger.warn('sign-out URL unavailable', { service: 'workos', operation: 'getLogoutUrl', ...errorFields(error) })
      target = undefined
    }
    res.redirect(target ?? '/login')
  })

  return router
}
