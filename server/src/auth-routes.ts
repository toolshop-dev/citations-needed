// The sign-in routes: /login sends the browser to AuthKit, /callback takes the code back and sets the
// session cookie, POST /api/sign-in takes an email and password for a headless client, and POST /logout
// ends the session. They are mounted before the session gate.
import express, { type Router } from 'express'
import { clearSessionCookie, readCookie, sessionCookie } from './auth.ts'
import { errorFields, logger } from './log.ts'
import { classifySignInError, readCredentials } from './sign-in.ts'
import { SESSION_COOKIE, type SessionService } from './session.ts'

const jsonBody = express.json()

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

  // The request body is never logged. A refusal is answered with one error word, so the caller cannot tell
  // a wrong email from a wrong password. The SDK's message text is not logged either.
  router.post('/api/sign-in', (req, res, next) => {
    // express.json passes a parse error with a status: 413 when the body is over its limit, 400 when it is malformed.
    jsonBody(req, res, (parseError?: unknown) => {
      if (!parseError) next()
      else if ((parseError as { status?: unknown }).status === 413) res.status(413).json({ error: 'payload_too_large' })
      else res.status(400).json({ error: 'invalid_request' })
    })
  }, async (req, res) => {
    const credentials = readCredentials(req.body)
    if (!credentials) {
      res.status(400).json({ error: 'invalid_request' })
      return
    }
    try {
      const { sealedSession } = await session.signIn(credentials.email, credentials.password)
      res.appendHeader('Set-Cookie', sessionCookie(sealedSession, secureCookie))
      res.json({ status: 'ok' })
    } catch (error) {
      const failure = classifySignInError(error)
      const level = failure.error === 'unavailable' ? 'error' : 'warn'
      logger[level]('sign-in refused', {
        service: 'workos',
        operation: 'authenticateWithPassword',
        outcome: failure.error,
        ...errorFields(error),
      })
      if (failure.error === 'rate_limited') {
        if (failure.retryAfter !== null) res.setHeader('Retry-After', String(failure.retryAfter))
        res.status(429).json({ error: 'rate_limited', retryAfter: failure.retryAfter })
      } else if (failure.error === 'invalid_credentials') {
        res.status(401).json({ error: 'invalid_credentials' })
      } else if (failure.error === 'unavailable') {
        res.status(503).json({ error: 'unavailable' })
      } else {
        res.status(403).json({ error: failure.error })
      }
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
