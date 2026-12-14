// The sign-in routes: /login sends the browser to AuthKit, /callback takes the code back and sets the
// session cookie, POST /api/sign-in takes an email and password for a headless client, and POST /logout
// ends the session. They are mounted before the session gate.
import express, { type Router } from 'express'
import { clearSessionCookie, pendingCookie, readCookie, sessionCookie } from './auth.ts'
import { errorFields, logger } from './log.ts'
import { classifyResendError, classifySignInError, classifyVerifyError, readCredentials } from './sign-in.ts'
import { classifyResetConfirmError, classifyResetRequestError, passwordProblem, readResetConfirm, readResetRequest } from './password-reset.ts'
import { PENDING_COOKIE, SESSION_COOKIE, type SessionService } from './session.ts'

const jsonBody = express.json()

// Reads a JSON body under the same 100kb limit for every route that takes one. A body over the limit is 413, a
// malformed one is 400, and either is answered here so the route handler only sees a parsed body.
const parseJson = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  jsonBody(req, res, (parseError?: unknown) => {
    if (!parseError) next()
    else if ((parseError as { status?: unknown }).status === 413) res.status(413).json({ error: 'payload_too_large' })
    else res.status(400).json({ error: 'invalid_request' })
  })
}

// A non-empty string field from a parsed JSON body, or undefined.
function stringField(body: unknown, field: string): string | undefined {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return undefined
  const value = (body as Record<string, unknown>)[field]
  return typeof value === 'string' && value !== '' ? value : undefined
}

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
  router.post('/api/sign-in', parseJson, async (req, res) => {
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
      } else if (failure.error === 'email_verification_required') {
        // The pending token goes to the client in the body, so the verification screen can finish. The user ID is also
        // in the body for display, but resend does not trust it: resend reads the user ID only from the wos-pending cookie,
        // which this answer sets (tamper-evident, and only when WorkOS sent a user ID).
        if (failure.userId !== null) res.appendHeader('Set-Cookie', pendingCookie(session.pendingUserToken(failure.userId), secureCookie))
        res.status(403).json({
          error: failure.error,
          pendingAuthenticationToken: failure.pendingAuthenticationToken,
          userId: failure.userId,
        })
      } else {
        res.status(403).json({ error: failure.error })
      }
    }
  })

  // The second step of an email-verification sign-in: the pending token from the 403 and the six-digit code.
  // The code is never logged. A refusal is answered with invalid_code (the inferred mapping; see classifyVerifyError).
  router.post('/api/sign-in/verify', parseJson, async (req, res) => {
    const pendingAuthenticationToken = stringField(req.body, 'pendingAuthenticationToken')
    const code = stringField(req.body, 'code')
    if (!pendingAuthenticationToken || !code) {
      res.status(400).json({ error: 'invalid_request' })
      return
    }
    try {
      const { sealedSession } = await session.verifyEmailCode(pendingAuthenticationToken, code)
      res.appendHeader('Set-Cookie', sessionCookie(sealedSession, secureCookie))
      res.json({ status: 'ok' })
    } catch (error) {
      const failure = classifyVerifyError(error)
      logger[failure.error === 'unavailable' ? 'error' : 'warn']('verification refused', {
        service: 'workos',
        operation: 'authenticateWithEmailVerification',
        outcome: failure.error,
        ...errorFields(error),
      })
      if (failure.error === 'rate_limited') {
        if (failure.retryAfter !== null) res.setHeader('Retry-After', String(failure.retryAfter))
        res.status(429).json({ error: 'rate_limited', retryAfter: failure.retryAfter })
      } else if (failure.error === 'invalid_code') {
        res.status(400).json({ error: 'invalid_code' })
      } else {
        res.status(503).json({ error: 'unavailable' })
      }
    }
  })

  // Sends the verification email again, to the user the wos-pending cookie was made for. The body is not read for a user
  // ID, so a caller cannot name a user; a request with no valid cookie calls nothing on WorkOS. The ID is never logged.
  router.post('/api/sign-in/resend', parseJson, async (req, res) => {
    const userId = session.pendingUserId(readCookie(req.headers.cookie, PENDING_COOKIE))
    if (!userId) {
      res.status(401).json({ error: 'unauthenticated' })
      return
    }
    try {
      await session.sendVerificationCode(userId)
      res.json({ status: 'sent' })
    } catch (error) {
      const failure = classifyResendError(error)
      logger[failure.error === 'unavailable' ? 'error' : 'warn']('verification resend refused', {
        service: 'workos',
        operation: 'sendVerificationEmail',
        outcome: failure.error,
        ...errorFields(error),
      })
      if (failure.error === 'rate_limited') {
        if (failure.retryAfter !== null) res.setHeader('Retry-After', String(failure.retryAfter))
        res.status(429).json({ error: 'rate_limited', retryAfter: failure.retryAfter })
      } else if (failure.error === 'invalid_request') {
        res.status(400).json({ error: 'invalid_request' })
      } else {
        res.status(503).json({ error: 'unavailable' })
      }
    }
  })

  // Asks WorkOS to send a reset link. Every well-formed email gets the same 200, whether or not WorkOS has the account,
  // so the answer does not show who has an account. The email is never logged.
  router.post('/api/password-reset', parseJson, async (req, res) => {
    const request = readResetRequest(req.body)
    if (!request) {
      res.status(400).json({ error: 'invalid_request' })
      return
    }
    try {
      await session.requestPasswordReset(request.email)
    } catch (error) {
      const outcome = classifyResetRequestError(error)
      if (outcome.error === 'no_account') {
        res.json({ status: 'ok' })
        return
      }
      logger[outcome.error === 'unavailable' ? 'error' : 'warn']('password reset refused', {
        service: 'workos',
        operation: 'createPasswordReset',
        outcome: outcome.error,
        ...errorFields(error),
      })
      if (outcome.error === 'rate_limited') {
        if (outcome.retryAfter !== null) res.setHeader('Retry-After', String(outcome.retryAfter))
        res.status(429).json({ error: 'rate_limited', retryAfter: outcome.retryAfter })
      } else {
        res.status(503).json({ error: 'unavailable' })
      }
      return
    }
    res.json({ status: 'ok' })
  })

  // Sets the password with the token from the emailed link. The rule is checked here before WorkOS is called, so a
  // password the screen would refuse is refused by the server too. Neither the token nor the password is logged.
  router.post('/api/password-reset/confirm', parseJson, async (req, res) => {
    const confirm = readResetConfirm(req.body)
    if (!confirm) {
      res.status(400).json({ error: 'invalid_request' })
      return
    }
    if (passwordProblem(confirm.newPassword)) {
      res.status(400).json({ error: 'weak_password' })
      return
    }
    try {
      await session.resetPassword(confirm.token, confirm.newPassword)
    } catch (error) {
      const outcome = classifyResetConfirmError(error)
      logger[outcome.error === 'unavailable' ? 'error' : 'warn']('password reset refused', {
        service: 'workos',
        operation: 'resetPassword',
        outcome: outcome.error,
        ...errorFields(error),
      })
      if (outcome.error === 'expired_or_used_link') {
        res.status(400).json({ error: 'expired_or_used_link' })
      } else if (outcome.error === 'rate_limited') {
        if (outcome.retryAfter !== null) res.setHeader('Retry-After', String(outcome.retryAfter))
        res.status(429).json({ error: 'rate_limited', retryAfter: outcome.retryAfter })
      } else {
        res.status(503).json({ error: 'unavailable' })
      }
      return
    }
    res.json({ status: 'ok' })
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
