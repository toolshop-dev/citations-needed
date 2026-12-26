import type { Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.ts'
import { createSessionService } from '../src/session.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'
import { loadConfig } from '../src/config.ts'

const webDistDir = '/nonexistent-web-dist'

async function start(buildInfo: { sha: string } | undefined, db: TestDb['db']) {
  const session = createSessionService({
    userManagement: { authenticateWithCode: async () => { throw new Error('unused') } } as never,
    clientId: 'client_test',
    cookiePassword: 'cookie-password-of-at-least-thirty-two-chars',
  })
  const app = createApp({ session, secureCookie: false, appOrigin: 'http://127.0.0.1', webDistDir, ping: async () => {}, db, buildInfo })
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  const { port } = server.address() as { port: number }
  return { server, base: `http://127.0.0.1:${port}` }
}

describe('GET /api/build', () => {
  let ctx: TestDb
  beforeAll(async () => {
    ctx = await createTestDb()
  })
  afterAll(async () => {
    await ctx.client.close()
  })

  it('returns the commit with no sign-in when build info is enabled', async () => {
    const { server, base } = await start({ sha: 'abc1234' }, ctx.db)
    try {
      const res = await fetch(`${base}/api/build`)
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ sha: 'abc1234' })
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })

  it('does not exist when build info is not enabled', async () => {
    const { server, base } = await start(undefined, ctx.db)
    try {
      const res = await fetch(`${base}/api/build`)
      expect(res.status).toBe(401)
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })

  it('loads the flag and the SHA from the environment, and stays off by default', () => {
    const base = { DATABASE_URL: 'postgres://x', APP_ORIGIN: 'https://example.com', WORKOS_CLIENT_ID: 'c', WORKOS_API_KEY: 'k', WORKOS_COOKIE_PASSWORD: 'cookie-password-of-at-least-thirty-two-chars' }
    expect(loadConfig(base).buildInfo).toBeUndefined()
    expect(loadConfig({ ...base, EXPOSE_BUILD_INFO: 'false', APP_BUILD_SHA: 'abc' }).buildInfo).toBeUndefined()
    expect(loadConfig({ ...base, EXPOSE_BUILD_INFO: 'true', APP_BUILD_SHA: 'abc1234' }).buildInfo).toEqual({ sha: 'abc1234' })
    expect(loadConfig({ ...base, EXPOSE_BUILD_INFO: 'true' }).buildInfo).toEqual({ sha: 'unknown' })
  })
})
