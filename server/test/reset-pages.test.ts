import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp, RESET_PAGE_PATHS } from '../src/app.ts'
import { createSessionService, type UserManagement } from '../src/session.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

// The reset pages are reached before any session exists: a user who has forgotten the password has no cookie.
const webDistDir = mkdtempSync(path.join(tmpdir(), 'cn-reset-'))
writeFileSync(path.join(webDistDir, 'index.html'), '<!doctype html><title>reset-shell-fixture</title>')
mkdirSync(path.join(webDistDir, 'assets'))
writeFileSync(path.join(webDistDir, 'assets', 'app.js'), 'console.log("bundle-fixture")')

let ctx: TestDb
let server: Server
let base: string

beforeAll(async () => {
  ctx = await createTestDb()
  const session = createSessionService({
    userManagement: { getAuthorizationUrl: () => 'https://auth.example.test/authorize' } as unknown as UserManagement,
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

describe('the reset pages are served without a session (gate list)', () => {
  it('pins the three reset paths', () => {
    expect([...RESET_PAGE_PATHS]).toEqual(['/forgot-password', '/check-your-email', '/set-password'])
  })

  for (const pathname of ['/forgot-password', '/check-your-email', '/set-password', '/set-password?token=tok_abc']) {
    it(`${pathname} answers the app shell with no cookie, not a redirect to /login`, async () => {
      const res = await fetch(`${base}${pathname}`, { redirect: 'manual' })
      expect(res.status).toBe(200)
      expect(res.headers.get('location')).toBeNull()
      expect(await res.text()).toContain('reset-shell-fixture')
    })
  }

  it('a built asset loads with no cookie, so the shell can mount its bundle', async () => {
    const res = await fetch(`${base}/assets/app.js`, { redirect: 'manual' })
    expect(res.status).toBe(200)
    expect(res.headers.get('location')).toBeNull()
    expect(await res.text()).toContain('bundle-fixture')
  })

  it('the root still goes to sign-in without a session', async () => {
    const res = await fetch(`${base}/`, { redirect: 'manual' })
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/login')
  })

  it('an API request still gets 401 without a session, not the bundle', async () => {
    const res = await fetch(`${base}/api/arguments`, { redirect: 'manual' })
    expect(res.status).toBe(401)
  })

  it('an unknown path still goes to sign-in without a session', async () => {
    const res = await fetch(`${base}/no-such-file.js`, { redirect: 'manual' })
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/login')
  })

  it('other pages still go to sign-in without a session', async () => {
    const res = await fetch(`${base}/bookmarks`, { redirect: 'manual' })
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/login')
  })
})
