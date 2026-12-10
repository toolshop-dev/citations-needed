import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Server } from 'node:http'
import { createApp } from '../src/app.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'
import { fakeSession } from './support/session.ts'
import { createUser } from '../src/data/users.ts'

let ctx: TestDb
let server: Server
let base: string

beforeAll(async () => {
  ctx = await createTestDb()
  await createUser(ctx.db, 'wos_alice')
  const webDistDir = mkdtempSync(path.join(tmpdir(), 'cn-web-'))
  writeFileSync(path.join(webDistDir, 'index.html'), 'fixture')
  const app = createApp({
    session: fakeSession(),
    secureCookie: false,
    appOrigin: 'http://127.0.0.1',
    webDistDir,
    ping: () => ctx.client.query('select 1'),
    db: ctx.db,
  })
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
})

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  await ctx.client.close()
})

describe('GET /api/health', () => {
  it('refuses without a session', async () => {
    expect((await fetch(`${base}/api/health`, { redirect: 'manual' })).status).toBe(401)
  })

  it('reports ok with a session and a reachable database', async () => {
    const res = await fetch(`${base}/api/health`, { headers: { Cookie: 'wos-session=alice' } })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ status: 'ok', database: 'ok' })
  })
})
