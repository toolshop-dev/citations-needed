import type { Server } from 'node:http'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { BadRequestException, GenericServerException, RateLimitExceededException } from '@workos-inc/node'
import { createApp } from '../src/app.ts'
import { createSessionService, type UserManagement } from '../src/session.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

// The reset calls are driven by a per-test behaviour, so each test sees what WorkOS would answer.
let resetRequest: (email: string) => Promise<unknown>
let confirmReset: (token: string, newPassword: string) => Promise<unknown>
let calls: Array<{ op: string; args: unknown[] }> = []

function fakeUserManagement(): UserManagement {
  const fake = {
    getAuthorizationUrl: () => 'https://auth.example.test/authorize',
    authenticateWithCode: async () => {
      throw new Error('not used')
    },
    authenticateWithPassword: async () => {
      throw new Error('not used')
    },
    createPasswordReset: async (options: { email: string }) => {
      calls.push({ op: 'createPasswordReset', args: [options.email] })
      return resetRequest(options.email)
    },
    resetPassword: async (options: { token: string; newPassword: string }) => {
      calls.push({ op: 'resetPassword', args: [options.token, options.newPassword] })
      return confirmReset(options.token, options.newPassword)
    },
    loadSealedSession: () => {
      throw new Error('not used')
    },
  }
  return fake as unknown as UserManagement
}

// Shaped like the SDK's own errors, with a message that repeats the email and token the caller sent.
const notFound = () => Object.assign(new Error('no user for nobody@example.test'), { status: 404 })
const badToken = () => new BadRequestException({ message: 'token nobody saw', requestID: 'req_bad' })
const serverDown = () => new GenericServerException(500, 'SDK message text', {}, 'req_down')

const STRONG = 'correct-horse-battery-staple-9Q'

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
  calls = []
  resetRequest = async () => ({})
  confirmReset = async () => ({})
})

const post = (pathname: string, body: unknown, init: { raw?: string } = {}) =>
  fetch(`${base}${pathname}`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/json' },
    body: init.raw ?? JSON.stringify(body),
  })

function captureLogs() {
  const lines: Array<Record<string, unknown>> = []
  const previousEnv = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  for (const method of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, method).mockImplementation((line: unknown) => {
      lines.push(JSON.parse(String(line)) as Record<string, unknown>)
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

describe('POST /api/password-reset (criterion 2)', () => {
  it('answers 200 {"status":"ok"} for a well-formed email WorkOS knows', async () => {
    const res = await post('/api/password-reset', { email: 'owner@example.test' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ status: 'ok' })
    expect(calls).toEqual([{ op: 'createPasswordReset', args: ['owner@example.test'] }])
  })

  it('answers the same 200 {"status":"ok"} for an email WorkOS does not know (the SDK throws a 404)', async () => {
    resetRequest = async () => {
      throw notFound()
    }
    const res = await post('/api/password-reset', { email: 'nobody@example.test' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ status: 'ok' })
  })

  it('answers the same 200 when WorkOS refuses an unknown email with a 400', async () => {
    resetRequest = async () => {
      throw badToken()
    }
    const res = await post('/api/password-reset', { email: 'nobody@example.test' })
    expect(await res.json()).toEqual({ status: 'ok' })
  })

  it('refuses a missing, empty or non-string email with 400 invalid_request, without calling WorkOS', async () => {
    for (const body of [{}, { email: '' }, { email: 7 }, [], 'owner@example.test']) {
      const res = await post('/api/password-reset', body)
      expect(res.status, JSON.stringify(body)).toBe(400)
      expect(await res.json()).toMatchObject({ error: 'invalid_request' })
    }
    const malformed = await post('/api/password-reset', undefined, { raw: '{"email":' })
    expect(malformed.status).toBe(400)
    expect(calls).toEqual([])
  })

  it('answers a JSON body over 100kb with 413 payload_too_large', async () => {
    const res = await post('/api/password-reset', undefined, { raw: JSON.stringify({ email: 'a'.repeat(110_000) }) })
    expect(res.status).toBe(413)
    expect(await res.json()).toMatchObject({ error: 'payload_too_large' })
  })

  it('answers a WorkOS rate limit with 429 rate_limited, the retryAfter seconds, and a Retry-After header', async () => {
    resetRequest = async () => {
      throw new RateLimitExceededException('slow down', 'req_rl', 42)
    }
    const res = await post('/api/password-reset', { email: 'owner@example.test' })
    expect(res.status).toBe(429)
    expect(res.headers.get('retry-after')).toBe('42')
    expect(await res.json()).toMatchObject({ error: 'rate_limited', retryAfter: 42 })
  })

  it('answers an unreachable WorkOS with 503 unavailable', async () => {
    resetRequest = async () => {
      throw serverDown()
    }
    const res = await post('/api/password-reset', { email: 'owner@example.test' })
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ error: 'unavailable' })
  })

  it('never logs the email, and logs a WorkOS failure with its status and code only', async () => {
    const logs = captureLogs()
    try {
      resetRequest = async () => {
        throw serverDown()
      }
      await post('/api/password-reset', { email: 'owner-SECRET@example.test' })
      const text = JSON.stringify(logs.lines)
      expect(text).not.toContain('owner-SECRET')
      expect(logs.lines.find((line) => line.msg === 'password reset refused')).toMatchObject({
        service: 'workos',
        operation: 'createPasswordReset',
        outcome: 'unavailable',
        status: 500,
      })
    } finally {
      logs.restore()
    }
  })

  it('is mounted before the session gate: no cookie, and the answer is not a 401', async () => {
    const res = await post('/api/password-reset', { email: 'owner@example.test' })
    expect(res.status).not.toBe(401)
    expect(res.status).not.toBe(302)
  })
})

describe('POST /api/password-reset/confirm (criteria 3 and 5)', () => {
  it('sets the password with the token and answers 200 {"status":"ok"}', async () => {
    const res = await post('/api/password-reset/confirm', { token: 'good-token', newPassword: STRONG })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ status: 'ok' })
    expect(calls).toEqual([{ op: 'resetPassword', args: ['good-token', STRONG] }])
  })

  it('refuses a missing or empty token or password with 400 invalid_request, without calling WorkOS', async () => {
    for (const body of [{}, { token: 'x' }, { newPassword: STRONG }, { token: '', newPassword: STRONG }, { token: 'x', newPassword: '' }]) {
      const res = await post('/api/password-reset/confirm', body)
      expect(res.status, JSON.stringify(body)).toBe(400)
      expect(await res.json()).toMatchObject({ error: 'invalid_request' })
    }
    expect(calls).toEqual([])
  })

  it('refuses a password under 10 characters with 400 weak_password, without calling WorkOS', async () => {
    const res = await post('/api/password-reset/confirm', { token: 'good-token', newPassword: 'Zq8!vT2#k' })
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ error: 'weak_password' })
    expect(calls).toEqual([])
  })

  it('refuses a password of 10 or more characters with a zxcvbn score under 3 with 400 weak_password', async () => {
    for (const newPassword of ['password12', 'aaaaaaaaaaaa']) {
      const res = await post('/api/password-reset/confirm', { token: 'good-token', newPassword })
      expect(res.status, newPassword).toBe(400)
      expect(await res.json()).toMatchObject({ error: 'weak_password' })
    }
    expect(calls).toEqual([])
  })

  it('answers a token WorkOS rejects (expired or used) with 400 expired_or_used_link', async () => {
    confirmReset = async () => {
      throw badToken()
    }
    const res = await post('/api/password-reset/confirm', { token: 'used-token', newPassword: STRONG })
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ error: 'expired_or_used_link' })
  })

  it('answers an unreachable WorkOS with 503 unavailable', async () => {
    confirmReset = async () => {
      throw serverDown()
    }
    const res = await post('/api/password-reset/confirm', { token: 'good-token', newPassword: STRONG })
    expect(res.status).toBe(503)
    expect(await res.json()).toMatchObject({ error: 'unavailable' })
  })

  it('answers a JSON body over 100kb with 413 payload_too_large', async () => {
    const res = await post('/api/password-reset/confirm', undefined, { raw: JSON.stringify({ token: 'x', newPassword: 'a'.repeat(110_000) }) })
    expect(res.status).toBe(413)
  })

  it('never logs the token or the password', async () => {
    const logs = captureLogs()
    try {
      confirmReset = async () => {
        throw badToken()
      }
      await post('/api/password-reset/confirm', { token: 'TOKEN-SECRET-1', newPassword: `${STRONG}-PASS-SECRET` })
      await post('/api/password-reset/confirm', { token: 'TOKEN-SECRET-2', newPassword: 'short-SECRET' })
      const text = JSON.stringify(logs.lines)
      expect(text).not.toContain('TOKEN-SECRET')
      expect(text).not.toContain('PASS-SECRET')
      expect(text).not.toContain('short-SECRET')
    } finally {
      logs.restore()
    }
  })
})
