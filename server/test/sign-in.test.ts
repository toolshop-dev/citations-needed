import type { Server } from 'node:http'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AuthenticationException,
  BadRequestException,
  GenericServerException,
  OauthException,
  RateLimitExceededException,
  UnauthorizedException,
} from '@workos-inc/node'
import { createApp } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { classifySignInError } from '../src/sign-in.ts'
import { createSessionService, type UserManagement } from '../src/session.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

// The password grant is driven by a per-test behaviour: it either resolves like WorkOS or throws the SDK's error.
type Attempt = { email: string; password: string }
let behaviour: (attempt: Attempt) => Promise<unknown>
let calls: Array<Attempt & { options: unknown }> = []

const alice = { id: 'wos_alice' }

function fakeUserManagement(): UserManagement {
  const fake = {
    authenticateWithPassword: async (options: Attempt & { clientId: string; session: unknown }) => {
      calls.push({ email: options.email, password: options.password, options })
      return behaviour({ email: options.email, password: options.password })
    },
    loadSealedSession: ({ sessionData }: { sessionData: string }) => ({
      authenticate: async () => ({ authenticated: true, user: alice }),
      refresh: async () => ({ authenticated: false, reason: 'invalid_session_cookie', retryable: false }),
      getLogoutUrl: async ({ returnTo }: { returnTo?: string }) =>
        `https://auth.example.test/logout?session=${sessionData}&return_to=${encodeURIComponent(returnTo ?? '')}`,
    }),
  }
  return fake as unknown as UserManagement
}

// Shapes the SDK's own error classes, so the mapping is tested against what the SDK really throws.
const sdkAuthError = (code: string) =>
  new AuthenticationException(400, { code, message: 'SDK message text', user: undefined } as never, 'req_auth')
const oauthError = (error: string) => new OauthException(400, 'req_oauth', error, 'SDK message text', {})

let ctx: TestDb
let server: Server
let base: string

beforeAll(async () => {
  ctx = await createTestDb()
  const session = createSessionService({
    userManagement: fakeUserManagement(),
    clientId: 'client_test',
    cookiePassword: 'cookie-password-of-at-least-thirty-two-chars',
  })
  const app = createApp({
    session,
    secureCookie: false,
    appOrigin: 'http://127.0.0.1',
    webDistDir: '/nonexistent-web-dist',
    ping: async () => {},
    db: ctx.db,
  })
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  const { port } = server.address() as { port: number }
  base = `http://127.0.0.1:${port}`
})

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  await ctx.client.close()
})

beforeEach(() => {
  calls = []
  behaviour = async () => ({ user: alice, sealedSession: 'sealed-password' })
})

const signIn = (body: unknown, init: { raw?: string } = {}) =>
  fetch(`${base}/api/sign-in`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/json' },
    body: init.raw ?? JSON.stringify(body),
  })

// Captures the JSON log lines written in production mode, so the test can read what would leave the process.
function captureLogs() {
  const lines: string[] = []
  const previousEnv = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  for (const method of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, method).mockImplementation((line: unknown) => {
      lines.push(String(line))
    })
  }
  return {
    lines,
    restore() {
      process.env.NODE_ENV = previousEnv
      vi.restoreAllMocks()
    },
  }
}

describe('the session cookie Secure flag comes from APP_ORIGIN', () => {
  const env = (appOrigin: string) => ({
    DATABASE_URL: 'postgres://app:not-a-real-password@localhost:5432/app',
    WORKOS_CLIENT_ID: 'client_test',
    WORKOS_API_KEY: 'sk_placeholder_key',
    WORKOS_COOKIE_PASSWORD: 'cookie-password-of-at-least-thirty-two-chars',
    APP_ORIGIN: appOrigin,
  })

  async function signInVia(appOrigin: string) {
    const config = loadConfig(env(appOrigin))
    const session = createSessionService({
      userManagement: fakeUserManagement(),
      clientId: config.workos.clientId,
      cookiePassword: config.workos.cookiePassword,
    })
    const app = createApp({ session, secureCookie: config.secureCookie, appOrigin: config.appOrigin, webDistDir: '/nonexistent-web-dist', ping: async () => {}, db: ctx.db })
    const local = await new Promise<Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s))
    })
    try {
      const { port } = local.address() as { port: number }
      return await fetch(`http://127.0.0.1:${port}/api/sign-in`, {
        method: 'POST',
        redirect: 'manual',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'owner@example.test', password: 'pw' }),
      })
    } finally {
      await new Promise<void>((resolve) => local.close(() => resolve()))
    }
  }

  it('https APP_ORIGIN: the session cookie carries Secure', async () => {
    const res = await signInVia('https://app.example.test')
    expect(res.headers.get('set-cookie')).toMatch(/;\s*Secure/)
  })

  it('http APP_ORIGIN: the session cookie has no Secure flag', async () => {
    const res = await signInVia('http://localhost:5173')
    expect(res.headers.get('set-cookie')).not.toMatch(/Secure/)
  })
})

describe('POST /api/sign-in (criteria 1-9)', () => {
  // Criterion 1
  it('signs in with JSON email and password, returns 200 ok and sets the HttpOnly SameSite=Lax session cookie', async () => {
    const res = await signIn({ email: 'owner@example.test', password: 'correct horse' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ status: 'ok' })
    const cookie = res.headers.get('set-cookie') ?? ''
    expect(cookie).toContain('wos-session=sealed-password')
    expect(cookie).toMatch(/HttpOnly/)
    expect(cookie).toMatch(/SameSite=Lax/)
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ email: 'owner@example.test', password: 'correct horse' })
    expect(calls[0].options).toMatchObject({ clientId: 'client_test', session: { sealSession: true } })
  })

  // Criterion 2
  it('refuses a missing or non-string email or password with 400 invalid_request, without calling WorkOS', async () => {
    const bodies: unknown[] = [
      {},
      { email: 'owner@example.test' },
      { password: 'correct horse' },
      { email: 42, password: 'correct horse' },
      { email: 'owner@example.test', password: ['not', 'a', 'string'] },
      { email: '   ', password: 'correct horse' },
      { email: 'owner@example.test', password: '' },
      ['an', 'array'],
      null,
    ]
    for (const body of bodies) {
      const res = await signIn(body)
      expect(res.status, JSON.stringify(body)).toBe(400)
      expect(await res.json()).toMatchObject({ error: 'invalid_request' })
    }
    const malformed = await signIn(undefined, { raw: '{"email": ' })
    expect(malformed.status).toBe(400)
    expect(await malformed.json()).toMatchObject({ error: 'invalid_request' })
    expect(calls).toHaveLength(0)
  })

  it('answers a JSON body over 100kb with 413 payload_too_large, without calling WorkOS', async () => {
    const oversized = JSON.stringify({ email: 'owner@example.test', password: 'x'.repeat(200 * 1024) })
    const res = await signIn(undefined, { raw: oversized })
    expect(res.status).toBe(413)
    expect(await res.json()).toMatchObject({ error: 'payload_too_large' })
    expect(calls).toHaveLength(0)
  })

  // Criterion 3
  it('answers wrong credentials with 401 invalid_credentials that does not say which of email or password was wrong', async () => {
    behaviour = async () => {
      throw oauthError('invalid_grant')
    }
    const res = await signIn({ email: 'owner@example.test', password: 'wrong' })
    expect(res.status).toBe(401)
    const body = (await res.json()) as Record<string, unknown>
    expect(body.error).toBe('invalid_credentials')
    expect(JSON.stringify(body)).not.toMatch(/email|password|SDK message/i)
    expect(res.headers.get('set-cookie')).toBeNull()
  })

  // A 401 is a misconfigured client (bad API key or client ID), not wrong credentials. It must not tell the
  // caller the password was wrong, and it must be logged as an error so the owner sees the misconfiguration.
  it('answers a misconfigured client (SDK 401, invalid_client, unauthorized_client) with 503 unavailable and logs at error', async () => {
    const cases: Array<[string, () => unknown]> = [
      ['UnauthorizedException', () => new UnauthorizedException('req_401')],
      ['OauthException invalid_client', () => new OauthException(401, 'req_oauth', 'invalid_client', 'SDK message text', {})],
      ['OauthException unauthorized_client', () => new OauthException(401, 'req_oauth', 'unauthorized_client', 'SDK message text', {})],
    ]
    for (const [name, make] of cases) {
      const logs = captureLogs()
      try {
        behaviour = async () => {
          throw make()
        }
        const res = await signIn({ email: 'owner@example.test', password: 'wrong' })
        expect(res.status, name).toBe(503)
        expect(await res.json(), name).toMatchObject({ error: 'unavailable' })
        expect(logs.lines.find((line) => line.includes('sign-in refused')), name).toContain('"level":"error"')
      } finally {
        logs.restore()
      }
    }
  })

  // Criterion 4
  it('answers too many attempts with 429 rate_limited, the retryAfter seconds, and a Retry-After header', async () => {
    behaviour = async () => {
      throw new RateLimitExceededException('Too many attempts', 'req_429', 30)
    }
    const res = await signIn({ email: 'owner@example.test', password: 'wrong' })
    expect(res.status).toBe(429)
    expect(await res.json()).toMatchObject({ error: 'rate_limited', retryAfter: 30 })
    expect(res.headers.get('retry-after')).toBe('30')
  })

  it('answers 429 with retryAfter null, and no Retry-After header, when WorkOS gives no wait', async () => {
    behaviour = async () => {
      throw new RateLimitExceededException('Too many attempts', 'req_429', null)
    }
    const res = await signIn({ email: 'owner@example.test', password: 'wrong' })
    expect(res.status).toBe(429)
    expect(await res.json()).toMatchObject({ error: 'rate_limited', retryAfter: null })
    expect(res.headers.get('retry-after')).toBeNull()
  })

  // Criterion 5
  it('answers an unreachable WorkOS (network error, timeout, 5xx) with 503 unavailable', async () => {
    behaviour = async () => {
      throw new TypeError('fetch failed')
    }
    const network = await signIn({ email: 'owner@example.test', password: 'pw' })
    expect(network.status).toBe(503)
    expect(await network.json()).toMatchObject({ error: 'unavailable' })

    behaviour = async () => {
      throw new GenericServerException(503, 'upstream down', {} as never, 'req_503')
    }
    const upstream = await signIn({ email: 'owner@example.test', password: 'pw' })
    expect(upstream.status).toBe(503)
    expect(await upstream.json()).toMatchObject({ error: 'unavailable' })
  })

  // Criterion 6
  it('answers email_verification_required with 403 email_verification_required', async () => {
    behaviour = async () => {
      throw sdkAuthError('email_verification_required')
    }
    const res = await signIn({ email: 'owner@example.test', password: 'pw' })
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ error: 'email_verification_required' })
  })

  // Criterion 6, the fields the verification screen needs: the pending token and the user ID from the SDK error.
  it('answers email_verification_required with the pending token and the user ID from the SDK error', async () => {
    behaviour = async () => {
      throw new AuthenticationException(
        403,
        {
          code: 'email_verification_required',
          message: 'SDK message text',
          pending_authentication_token: 'pat_from_workos',
          user: { id: 'wos_alice' },
        } as never,
        'req_verify',
      )
    }
    const res = await signIn({ email: 'owner@example.test', password: 'pw' })
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({
      error: 'email_verification_required',
      pendingAuthenticationToken: 'pat_from_workos',
      userId: 'wos_alice',
    })
    // No session is set. The wos-pending cookie is set, and carries no plain user ID.
    const cookies = res.headers.get('set-cookie') ?? ''
    expect(cookies).toMatch(/^wos-pending=/)
    expect(cookies).not.toContain('wos-session=')
    expect(cookies).not.toContain('wos_alice')
  })

  // Criterion 7
  it('answers an account that must use SSO or an organisation method with 403 not_permitted', async () => {
    for (const error of ['organization_authentication_methods_required', 'sso_required']) {
      behaviour = async () => {
        throw oauthError(error)
      }
      const res = await signIn({ email: 'owner@example.test', password: 'pw' })
      expect(res.status, error).toBe(403)
      expect(await res.json(), error).toMatchObject({ error: 'not_permitted' })
    }
    behaviour = async () => {
      throw sdkAuthError('sso_required')
    }
    const viaAuthError = await signIn({ email: 'owner@example.test', password: 'pw' })
    expect(viaAuthError.status).toBe(403)
    expect(await viaAuthError.json()).toMatchObject({ error: 'not_permitted' })
  })

  // Criterion 8
  it('a password sign-in followed by POST /logout ends the session and clears wos-session', async () => {
    const signedIn = await signIn({ email: 'owner@example.test', password: 'pw' })
    const cookie = signedIn.headers.get('set-cookie') ?? ''
    const sealed = /wos-session=([^;]+)/.exec(cookie)?.[1]
    expect(sealed).toBe('sealed-password')

    const out = await fetch(`${base}/logout`, {
      method: 'POST',
      redirect: 'manual',
      headers: { Cookie: `wos-session=${sealed}` },
    })
    expect(out.status).toBe(302)
    expect(out.headers.get('location')).toMatch(/^https:\/\/auth\.example\.test\/logout/)
    expect(out.headers.get('set-cookie')).toMatch(/wos-session=;.*Max-Age=0/)
  })

  // Criterion 9
  it('never returns or logs the password, the email, or the SDK message text', async () => {
    const logs = captureLogs()
    try {
      behaviour = async () => {
        throw new OauthException(400, 'req_secret', 'invalid_grant', 'no account for victim@example.test with hunter2-SECRET', {})
      }
      const failed = await signIn({ email: 'victim@example.test', password: 'hunter2-SECRET' })
      const failedBody = await failed.text()
      expect(failed.status).toBe(401)

      behaviour = async () => ({ user: alice, sealedSession: 'sealed-password' })
      const ok = await signIn({ email: 'victim@example.test', password: 'hunter2-SECRET' })
      const okBody = await ok.text()

      const everything = [failedBody, okBody, logs.lines.join('\n')].join('\n')
      expect(everything).not.toContain('hunter2-SECRET')
      expect(everything).not.toContain('victim@example.test')
      expect(everything).not.toContain('SDK message text')
      expect(logs.lines.find((line) => line.includes('sign-in refused'))).toContain('"status":400')
    } finally {
      logs.restore()
    }
  })
})

describe('classifySignInError (pure mapping, no network)', () => {
  it('maps an unknown error with no status to unavailable', () => {
    expect(classifySignInError(new Error('socket hang up'))).toEqual({ error: 'unavailable' })
    expect(classifySignInError('not an error')).toEqual({ error: 'unavailable' })
  })

  it('maps the live WorkOS wrong-password reply (HTTP 400, code invalid_credentials) to invalid_credentials', () => {
    // Shape confirmed against the live API: {"code":"invalid_credentials","message":"Invalid credentials for ..."}.
    const body = { code: 'invalid_credentials', message: "Invalid credentials for 'someone@example.test'." }
    expect(classifySignInError(new GenericServerException(400, body.message, body, 'req_live'))).toEqual({
      error: 'invalid_credentials',
    })
  })

  it('maps a 400 BadRequestException to invalid_credentials', () => {
    expect(classifySignInError(new BadRequestException({ requestID: 'req_400', message: 'bad' }))).toEqual({
      error: 'invalid_credentials',
    })
  })

  // Retry-After must be sane: the SDK passes the header through, and an HTTP-date gives NaN, a bad value can be
  // negative or fractional. Only a finite whole number of seconds (0 or more) is kept; anything else is null.
  it('keeps retryAfter only when it is a finite whole number of seconds at least 0', () => {
    const limited = (retryAfter: number) =>
      classifySignInError(new RateLimitExceededException('Too many attempts', 'req_429', retryAfter))
    expect(limited(NaN)).toEqual({ error: 'rate_limited', retryAfter: null })
    expect(limited(-5)).toEqual({ error: 'rate_limited', retryAfter: null })
    expect(limited(1.5)).toEqual({ error: 'rate_limited', retryAfter: null })
    expect(limited(Infinity)).toEqual({ error: 'rate_limited', retryAfter: null })
    expect(limited(0)).toEqual({ error: 'rate_limited', retryAfter: 0 })
    expect(limited(30)).toEqual({ error: 'rate_limited', retryAfter: 30 })
  })

  it('sends no Retry-After header when the SDK gives a NaN retryAfter', async () => {
    behaviour = async () => {
      throw new RateLimitExceededException('Too many attempts', 'req_429', NaN)
    }
    const res = await signIn({ email: 'owner@example.test', password: 'wrong' })
    expect(res.status).toBe(429)
    expect(await res.json()).toMatchObject({ error: 'rate_limited', retryAfter: null })
    expect(res.headers.get('retry-after')).toBeNull()
  })

  it('maps a 429 generic error with no retryAfter to rate_limited with null', () => {
    expect(classifySignInError(new GenericServerException(429, 'slow down', {} as never, 'req_429'))).toEqual({
      error: 'rate_limited',
      retryAfter: null,
    })
  })
})
