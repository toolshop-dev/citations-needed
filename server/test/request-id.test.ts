import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Server } from 'node:http'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.ts'
import type { SessionService } from '../src/session.ts'
import { createUser } from '../src/data/users.ts'
import { fakeSession, sessionCookie } from './support/session.ts'
import { createTestDb, type TestDb } from './support/pglite.ts'

const ID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const originalEnv = process.env.NODE_ENV

const webDistDir = mkdtempSync(path.join(tmpdir(), 'cn-web-'))
writeFileSync(path.join(webDistDir, 'index.html'), 'fixture')

let ctx: TestDb
let server: Server
let base: string

async function serve(session: SessionService): Promise<{ server: Server; base: string }> {
  const app = createApp({
    session,
    secureCookie: false,
    appOrigin: 'http://127.0.0.1',
    webDistDir,
    ping: async () => {},
    db: ctx.db,
  })
  const started = await new Promise<Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  const { port } = started.address() as { port: number }
  return { server: started, base: `http://127.0.0.1:${port}` }
}

beforeAll(async () => {
  ctx = await createTestDb()
  await createUser(ctx.db, 'wos_alice')
  const started = await serve(fakeSession())
  server = started.server
  base = started.base
}, 60_000)

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  await ctx.client.close()
})

afterEach(() => {
  process.env.NODE_ENV = originalEnv
  vi.restoreAllMocks()
})

// Every line the logger wrote, as parsed JSON. Production format, so each line is one object.
function captureJsonLines(): () => Array<Record<string, unknown>> {
  process.env.NODE_ENV = 'production'
  const lines: string[] = []
  for (const method of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, method).mockImplementation((line: unknown) => {
      lines.push(String(line))
    })
  }
  return () => lines.map((line) => JSON.parse(line) as Record<string, unknown>)
}

describe('X-Request-Id on responses', () => {
  it('every response carries an X-Request-Id, including the sign-in redirect', async () => {
    const res = await fetch(`${base}/login`, { redirect: 'manual' })
    expect(res.headers.get('x-request-id')).toMatch(ID_SHAPE)
  })

  it('a valid incoming X-Request-Id is reused as the response header', async () => {
    const res = await fetch(`${base}/api/health`, { headers: { 'X-Request-Id': 'trace_ABC-123', cookie: sessionCookie({ name: 'alice' }) } })
    expect(res.headers.get('x-request-id')).toBe('trace_ABC-123')
  })

  it.each([
    ['longer than 64 characters', 'a'.repeat(65)],
    ['with a space', 'has space'],
    ['with a slash', 'a/b'],
  ])('an incoming X-Request-Id %s is replaced with a generated one', async (_label, value) => {
    const res = await fetch(`${base}/login`, { redirect: 'manual', headers: { 'X-Request-Id': value } })
    const id = res.headers.get('x-request-id')
    expect(id).not.toBe(value)
    expect(id).toMatch(ID_SHAPE)
  })

  it('a 401 from the session gate has the header, and its log line names the same request', async () => {
    const lines = captureJsonLines()
    const res = await fetch(`${base}/api/arguments`, { headers: { 'X-Request-Id': 'trace-401' } })
    expect(res.status).toBe(401)
    expect(res.headers.get('x-request-id')).toBe('trace-401')
    const completed = lines().find((entry) => entry.msg === 'request completed' && entry.status === 401)
    expect(completed?.requestId).toBe('trace-401')
  })

  it('a JSON error body from an API route carries the same requestId as the header', async () => {
    const res = await fetch(`${base}/api/arguments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Request-Id': 'err-400', cookie: sessionCookie({ name: 'alice' }) },
      body: JSON.stringify({}),
    })
    expect(res.status).toBe(400)
    expect(res.headers.get('x-request-id')).toBe('err-400')
    expect(await res.json()).toEqual({ error: 'text is required', requestId: 'err-400' })
  })

  it('a session-gate failure logs with the request ID of the request that failed', async () => {
    const failing: SessionService = {
      ...fakeSession(),
      check: async () => {
        throw Object.assign(new Error('workos unreachable'), { status: 503 })
      },
    }
    const started = await serve(failing)
    try {
      const lines = captureJsonLines()
      const res = await fetch(`${started.base}/api/arguments`, {
        headers: { 'X-Request-Id': 'trace-503', cookie: sessionCookie({ name: 'alice' }) },
      })
      expect(res.status).toBe(503)
      expect(res.headers.get('x-request-id')).toBe('trace-503')
      const failure = lines().find((entry) => entry.msg === 'session check failed')
      expect(failure?.requestId).toBe('trace-503')
    } finally {
      await new Promise<void>((resolve) => started.server.close(() => resolve()))
    }
  })
})

describe('request logging: the debug trace', () => {
  it('writes a debug line when each request starts in development, and none in production', async () => {
    const lines: string[] = []
    for (const method of ['log', 'warn', 'error'] as const) {
      vi.spyOn(console, method).mockImplementation((line: unknown) => {
        lines.push(String(line))
      })
    }
    process.env.NODE_ENV = 'development'
    await fetch(`${base}/api/health`)
    expect(lines.filter((line) => /DEBUG/.test(line) && /request started/.test(line))).toHaveLength(1)

    lines.length = 0
    process.env.NODE_ENV = 'production'
    await fetch(`${base}/api/health`)
    expect(lines.some((line) => /request started/.test(line))).toBe(false)
  })
})
