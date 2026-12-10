import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.ts'
import { createSessionService, type UserManagement } from '../src/session.ts'
import { createUser } from '../src/data/users.ts'
import { users } from '../src/db/schema.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

// The real session service, over a fake SDK: no network call to WorkOS.
function fakeUserManagement(): UserManagement {
  const user = { id: 'wos_alice' }
  const fake = {
    getAuthorizationUrl: (o: { provider: string; redirectUri: string; clientId: string }) =>
      `https://auth.example.test/authorize?provider=${o.provider}&client_id=${o.clientId}&redirect_uri=${encodeURIComponent(o.redirectUri)}`,
    authenticateWithCode: async ({ code }: { code: string }) => {
      // Shaped like the SDK's error: a status and a code, and a message that repeats the code the caller sent.
      if (code !== 'good-code') throw Object.assign(new Error(`invalid code ${code}`), { status: 400, code: 'invalid_grant' })
      return { user, sealedSession: 'sealed-new' }
    },
    loadSealedSession: ({ sessionData }: { sessionData: string }) => ({
      authenticate: async () =>
        sessionData === 'valid'
          ? { authenticated: true, user }
          : // A WorkOS user with no owner row yet: its first sign-in creates one.
            sessionData === 'new'
            ? { authenticated: true, user: { id: 'wos_other' } }
            : { authenticated: false, reason: 'invalid_session_cookie' },
      refresh: async () =>
        sessionData === 'expired'
          ? { authenticated: true, user, sealedSession: 'sealed-refreshed' }
          : { authenticated: false, reason: 'invalid_session_cookie', retryable: false },
      getLogoutUrl: async ({ returnTo }: { returnTo?: string }) => {
        if (sessionData === 'broken') throw Object.assign(new Error('logout unavailable'), { status: 503 })
        return `https://auth.example.test/logout?return_to=${encodeURIComponent(returnTo ?? '')}`
      },
    }),
  }
  return fake as unknown as UserManagement
}

const webDistDir = mkdtempSync(path.join(tmpdir(), 'cn-web-'))
writeFileSync(path.join(webDistDir, 'index.html'), '<!doctype html><title>fixture</title>')

let ctx: TestDb
let server: Server
let base: string

beforeAll(async () => {
  ctx = await createTestDb()
  await createUser(ctx.db, 'wos_alice')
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
    webDistDir,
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

// Does not follow redirects, so the test sees the Location and Set-Cookie of each response.
const go = (pathname: string, init: RequestInit & { cookie?: string } = {}) => {
  const { cookie, ...rest } = init
  return fetch(`${base}${pathname}`, {
    redirect: 'manual',
    ...rest,
    headers: cookie ? { Cookie: cookie } : {},
  })
}

describe('the session gate', () => {
  it('refuses an API request with no session: 401, no body, no sign-in redirect', async () => {
    const res = await go('/api/session')
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('')
  })

  it('sends the app shell to the sign-in page when there is no session', async () => {
    const res = await go('/')
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/login')
  })

  it('refuses an unknown session value', async () => {
    expect((await go('/api/session', { cookie: 'wos-session=garbage' })).status).toBe(401)
  })

  it('creates an owner on a WorkOS user first sign-in, and leaves the existing owners alone', async () => {
    const res = await go('/api/session', { cookie: 'wos-session=new' })
    expect(res.status).toBe(200)
    const rows = await ctx.db.select({ workosUserId: users.workosUserId }).from(users)
    expect(rows.map((r) => r.workosUserId).sort()).toEqual(['wos_alice', 'wos_other'])
  })

  it('lets a valid session through to the API and the app shell', async () => {
    expect((await go('/api/session', { cookie: 'wos-session=valid' })).status).toBe(200)
    const shell = await go('/', { cookie: 'wos-session=valid' })
    expect(shell.status).toBe(200)
    expect(await shell.text()).toContain('fixture')
  })

  it('sets the refreshed session cookie when the access token had expired', async () => {
    const res = await go('/api/session', { cookie: 'wos-session=expired' })
    expect(res.status).toBe(200)
    expect(res.headers.get('set-cookie')).toContain('wos-session=sealed-refreshed')
  })

  it('does not force sign-in on the health route once a session exists, and refuses it without one', async () => {
    expect((await go('/api/health')).status).toBe(401)
    expect((await go('/api/health', { cookie: 'wos-session=valid' })).status).toBe(200)
  })
})

describe('sign-in routes', () => {
  it('/login sends the browser to AuthKit with the client and the redirect URI, and no sign-up screen', async () => {
    const res = await go('/login')
    expect(res.status).toBe(302)
    const location = new URL(res.headers.get('location') ?? '')
    expect(location.origin + location.pathname).toBe('https://auth.example.test/authorize')
    expect(location.searchParams.get('provider')).toBe('authkit')
    expect(location.searchParams.get('client_id')).toBe('client_test')
    expect(location.searchParams.get('redirect_uri')).toBe('http://127.0.0.1/callback')
    expect(location.searchParams.has('screen_hint')).toBe(false)
  })

  it('/callback without a code is refused', async () => {
    expect((await go('/callback')).status).toBe(400)
  })

  it('/callback with a good code sets an HttpOnly, SameSite=Lax session cookie and goes to the app', async () => {
    const res = await go('/callback?code=good-code')
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/')
    const cookie = res.headers.get('set-cookie') ?? ''
    expect(cookie).toContain('wos-session=sealed-new')
    expect(cookie).toMatch(/HttpOnly/)
    expect(cookie).toMatch(/SameSite=Lax/)
    expect(cookie).not.toMatch(/Secure/)
  })

  it('/callback with a bad code goes back to sign-in and sets no cookie', async () => {
    const res = await go('/callback?code=bad-code')
    expect(res.headers.get('location')).toBe('/login')
    expect(res.headers.get('set-cookie')).toBeNull()
  })

  it('there is no sign-up route: sign-up paths are not served, even with a session', async () => {
    for (const pathname of ['/sign-up', '/signup', '/register']) {
      expect((await go(pathname, { cookie: 'wos-session=valid' })).status, pathname).toBe(404)
    }
  })

  it('POST /logout clears the cookie and goes to the WorkOS logout URL', async () => {
    const res = await go('/logout', { method: 'POST', cookie: 'wos-session=valid' })
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toMatch(/^https:\/\/auth\.example\.test\/logout/)
    expect(res.headers.get('set-cookie')).toMatch(/wos-session=;.*Max-Age=0/)
  })

  it('a failing code exchange logs the WorkOS operation, status and code, never the code, and still goes to /login', async () => {
    const lines: Array<Record<string, unknown>> = []
    const previousEnv = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    for (const method of ['log', 'warn', 'error'] as const) {
      vi.spyOn(console, method).mockImplementation((line: unknown) => {
        lines.push(JSON.parse(String(line)) as Record<string, unknown>)
      })
    }
    try {
      const res = await go('/callback?code=code-SECRET-777')
      expect(res.status).toBe(302)
      expect(res.headers.get('location')).toBe('/login')
      expect(lines.find((line) => line.msg === 'sign-in failed')).toMatchObject({
        service: 'workos',
        operation: 'authenticateWithCode',
        status: 400,
        code: 'invalid_grant',
      })
      expect(JSON.stringify(lines)).not.toContain('code-SECRET-777')
    } finally {
      process.env.NODE_ENV = previousEnv
      vi.restoreAllMocks()
    }
  })

  it('a failing sign-out URL logs a warning with the operation, and the browser still goes to /login', async () => {
    const lines: Array<Record<string, unknown>> = []
    const previousEnv = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    for (const method of ['log', 'warn', 'error'] as const) {
      vi.spyOn(console, method).mockImplementation((line: unknown) => {
        lines.push(JSON.parse(String(line)) as Record<string, unknown>)
      })
    }
    try {
      const res = await go('/logout', { method: 'POST', cookie: 'wos-session=broken' })
      expect(res.headers.get('location')).toBe('/login')
      expect(lines.find((line) => line.msg === 'sign-out URL unavailable')).toMatchObject({
        level: 'warn',
        service: 'workos',
        operation: 'getLogoutUrl',
        status: 503,
      })
    } finally {
      process.env.NODE_ENV = previousEnv
      vi.restoreAllMocks()
    }
  })

  it('GET /logout is not a route, so a link cannot end a session', async () => {
    expect((await go('/logout', { cookie: 'wos-session=valid' })).status).toBe(404)
  })
})
