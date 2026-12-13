import type { Server } from 'node:http'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BadRequestException,
  GenericServerException,
  OauthException,
  RateLimitExceededException,
  UnauthorizedException,
} from '@workos-inc/node'
import { createApp } from '../src/app.ts'
import { createSessionService, type UserManagement } from '../src/session.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

// Each WorkOS call is driven by a per-test behaviour: it resolves like WorkOS or throws the SDK's error.
type VerifyCall = { code: string; pendingAuthenticationToken: string; options: unknown }
let verifyBehaviour: (call: VerifyCall) => Promise<unknown>
let verifyCalls: VerifyCall[] = []
let sendBehaviour: (userId: string) => Promise<unknown>
let sendCalls: string[] = []

const alice = { id: 'wos_alice' }

function fakeUserManagement(): UserManagement {
  const fake = {
    getAuthorizationUrl: () => 'https://auth.example.test/authorize',
    authenticateWithCode: async () => {
      throw new Error('not used by these tests')
    },
    authenticateWithPassword: async () => {
      throw new Error('not used by these tests')
    },
    authenticateWithEmailVerification: async (options: { code: string; pendingAuthenticationToken: string; clientId: string; session: unknown }) => {
      const call = { code: options.code, pendingAuthenticationToken: options.pendingAuthenticationToken, options }
      verifyCalls.push(call)
      return verifyBehaviour(call)
    },
    sendVerificationEmail: async ({ userId }: { userId: string }) => {
      sendCalls.push(userId)
      return sendBehaviour(userId)
    },
    loadSealedSession: () => ({
      authenticate: async () => ({ authenticated: true, user: alice }),
      refresh: async () => ({ authenticated: false, reason: 'invalid_session_cookie', retryable: false }),
      getLogoutUrl: async () => 'https://auth.example.test/logout',
    }),
  }
  return fake as unknown as UserManagement
}

let ctx: TestDb
let server: Server
let base: string

beforeAll(async () => {
  ctx = await createTestDb()
  const session = createSessionService({
    userManagement: fakeUserManagement(),
    clientId: 'client_test',
    redirectUri: 'http://127.0.0.1/callback',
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
  verifyCalls = []
  sendCalls = []
  verifyBehaviour = async () => ({ user: alice, sealedSession: 'sealed-verified' })
  sendBehaviour = async () => ({})
})

const post = (path: string, body: unknown, init: { raw?: string } = {}) =>
  fetch(`${base}${path}`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/json' },
    body: init.raw ?? JSON.stringify(body),
  })

const verify = (body: unknown, init: { raw?: string } = {}) => post('/api/sign-in/verify', body, init)
const resend = (body: unknown, init: { raw?: string } = {}) => post('/api/sign-in/resend', body, init)

// Captures the log lines written in production mode, so a test can read what would leave the process.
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

describe('POST /api/sign-in/verify', () => {
  it('with a correct code, sets the HttpOnly SameSite=Lax session cookie and answers 200 ok', async () => {
    const res = await verify({ pendingAuthenticationToken: 'pat_1', code: '483206' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ status: 'ok' })
    const cookie = res.headers.get('set-cookie') ?? ''
    expect(cookie).toContain('wos-session=sealed-verified')
    expect(cookie).toMatch(/HttpOnly/)
    expect(cookie).toMatch(/SameSite=Lax/)
    expect(verifyCalls).toHaveLength(1)
    expect(verifyCalls[0]).toMatchObject({ code: '483206', pendingAuthenticationToken: 'pat_1' })
    expect(verifyCalls[0].options).toMatchObject({ clientId: 'client_test', session: { sealSession: true } })
  })

  it('answers a code WorkOS refuses with 400 invalid_code and sets no cookie', async () => {
    // Inferred mapping: WorkOS refuses a wrong or expired code with an HTTP 400. No distinct expired-code code is documented.
    verifyBehaviour = async () => {
      throw new BadRequestException({ requestID: 'req_bad', message: 'SDK message text' })
    }
    const res = await verify({ pendingAuthenticationToken: 'pat_1', code: '000000' })
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ error: 'invalid_code' })
    expect(res.headers.get('set-cookie')).toBeNull()
  })

  it('answers an OAuth refusal of the code with 400 invalid_code', async () => {
    verifyBehaviour = async () => {
      throw new OauthException(400, 'req_oauth', 'invalid_grant', 'SDK message text', {})
    }
    const res = await verify({ pendingAuthenticationToken: 'pat_expired', code: '000000' })
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ error: 'invalid_code' })
  })

  it('refuses a missing or non-string pendingAuthenticationToken or code with 400 invalid_request, without calling WorkOS', async () => {
    const bodies: unknown[] = [
      {},
      { pendingAuthenticationToken: 'pat_1' },
      { code: '483206' },
      { pendingAuthenticationToken: 'pat_1', code: 483206 },
      { pendingAuthenticationToken: ['pat_1'], code: '483206' },
      { pendingAuthenticationToken: '', code: '483206' },
      { pendingAuthenticationToken: 'pat_1', code: '' },
      ['an', 'array'],
      null,
    ]
    for (const body of bodies) {
      const res = await verify(body)
      expect(res.status, JSON.stringify(body)).toBe(400)
      expect(await res.json()).toMatchObject({ error: 'invalid_request' })
    }
    const malformed = await verify(undefined, { raw: '{"code": ' })
    expect(malformed.status).toBe(400)
    expect(await malformed.json()).toMatchObject({ error: 'invalid_request' })
    expect(verifyCalls).toHaveLength(0)
  })

  it('answers an unreachable WorkOS with 503 unavailable', async () => {
    verifyBehaviour = async () => {
      throw new TypeError('fetch failed')
    }
    const res = await verify({ pendingAuthenticationToken: 'pat_1', code: '483206' })
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ error: 'unavailable' })
  })

  it('answers a misconfigured client (SDK 401) with 503 unavailable, not invalid_code', async () => {
    verifyBehaviour = async () => {
      throw new UnauthorizedException('req_401')
    }
    const res = await verify({ pendingAuthenticationToken: 'pat_1', code: '483206' })
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ error: 'unavailable' })
  })

  it('never returns or logs the code or the pending token', async () => {
    const logs = captureLogs()
    try {
      verifyBehaviour = async () => {
        throw new OauthException(400, 'req_secret', 'invalid_grant', 'SDK message text with 918273 and pat_secret_xyz', {})
      }
      const res = await verify({ pendingAuthenticationToken: 'pat_secret_xyz', code: '918273' })
      const body = await res.text()
      const everything = [body, logs.lines.join('\n')].join('\n')
      expect(everything).not.toContain('918273')
      expect(everything).not.toContain('pat_secret_xyz')
      expect(everything).not.toContain('SDK message text')
      expect(logs.lines.find((line) => line.includes('verification refused'))).toContain('"status":400')
    } finally {
      logs.restore()
    }
  })
})

describe('POST /api/sign-in/resend', () => {
  it('with a userId, calls sendVerificationEmail and answers 200 sent', async () => {
    const res = await resend({ userId: 'wos_alice' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ status: 'sent' })
    expect(sendCalls).toEqual(['wos_alice'])
  })

  it('answers a WorkOS 429 with 429 rate_limited and the Retry-After header when WorkOS gives one', async () => {
    sendBehaviour = async () => {
      throw new RateLimitExceededException('Too many attempts', 'req_429', 45)
    }
    const res = await resend({ userId: 'wos_alice' })
    expect(res.status).toBe(429)
    expect(await res.json()).toMatchObject({ error: 'rate_limited', retryAfter: 45 })
    expect(res.headers.get('retry-after')).toBe('45')
  })

  it('answers a WorkOS 429 with no wait given with 429 rate_limited and no Retry-After header', async () => {
    sendBehaviour = async () => {
      throw new RateLimitExceededException('Too many attempts', 'req_429', NaN)
    }
    const res = await resend({ userId: 'wos_alice' })
    expect(res.status).toBe(429)
    expect(await res.json()).toMatchObject({ error: 'rate_limited', retryAfter: null })
    expect(res.headers.get('retry-after')).toBeNull()
  })

  it('answers an unreachable WorkOS with 503 unavailable', async () => {
    sendBehaviour = async () => {
      throw new GenericServerException(503, 'upstream down', {} as never, 'req_503')
    }
    const res = await resend({ userId: 'wos_alice' })
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ error: 'unavailable' })
  })

  it('refuses a missing, empty or non-string userId with 400 invalid_request, without calling WorkOS', async () => {
    const bodies: unknown[] = [{}, { userId: '' }, { userId: 7 }, { userId: null }, ['wos_alice'], null]
    for (const body of bodies) {
      const res = await resend(body)
      expect(res.status, JSON.stringify(body)).toBe(400)
      expect(await res.json()).toMatchObject({ error: 'invalid_request' })
    }
    const malformed = await resend(undefined, { raw: '{"userId": ' })
    expect(malformed.status).toBe(400)
    expect(sendCalls).toHaveLength(0)
  })
})
