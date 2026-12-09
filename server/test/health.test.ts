import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app.ts'
import { createDatabase } from '../src/db/client.ts'

const users = [{ name: 'alice', password: 'alice-test-password' }]
const webDistDir = mkdtempSync(path.join(tmpdir(), 'cn-web-'))
writeFileSync(path.join(webDistDir, 'index.html'), 'fixture')
const auth = 'Basic ' + Buffer.from('alice:alice-test-password').toString('base64')

async function withApp(databaseUrl: string, run: (base: string) => Promise<void>) {
  const { pool } = createDatabase(databaseUrl)
  const app = createApp({ users, webDistDir, ping: () => pool.query('select 1') })
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  const { port } = server.address() as { port: number }
  try {
    await run(`http://127.0.0.1:${port}`)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    await pool.end()
  }
}

describe('GET /api/health database check', () => {
  it('returns 503 with database error when Postgres is unreachable', async () => {
    await withApp('postgres://app:closed-port-test@127.0.0.1:1/app', async (base) => {
      const res = await fetch(`${base}/api/health`, { headers: { Authorization: auth } })
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({ status: 'error', database: 'error' })
    })
  })

  it.skipIf(!process.env.TEST_DATABASE_URL)('returns ok when select 1 succeeds', async () => {
    await withApp(process.env.TEST_DATABASE_URL!, async (base) => {
      const res = await fetch(`${base}/api/health`, { headers: { Authorization: auth } })
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ status: 'ok', database: 'ok' })
    })
  })
})
