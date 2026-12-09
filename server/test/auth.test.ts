import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.ts'

const users = [
  { name: 'alice', password: 'alice-test-password' },
  { name: 'bob', password: 'bob-test-password' },
]

const webDistDir = mkdtempSync(path.join(tmpdir(), 'cn-web-'))
writeFileSync(path.join(webDistDir, 'index.html'), '<!doctype html><title>fixture</title>')

let server: Server
let base: string

beforeAll(async () => {
  const app = createApp({ users, webDistDir, ping: async () => {} })
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  const { port } = server.address() as { port: number }
  base = `http://127.0.0.1:${port}`
})

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())))

const basic = (user: string, password: string) =>
  'Basic ' + Buffer.from(`${user}:${password}`).toString('base64')

const health = (authorization?: string) =>
  fetch(`${base}/api/health`, { headers: authorization ? { Authorization: authorization } : {} })

describe('basic auth on /api/health', () => {
  it('returns 401 with a Basic challenge and no body when no credentials are sent', async () => {
    const res = await health()
    expect(res.status).toBe(401)
    expect(res.headers.get('www-authenticate')).toMatch(/^Basic/)
    expect(await res.text()).toBe('')
  })

  it('accepts user one with the right password', async () => {
    expect((await health(basic('alice', 'alice-test-password'))).status).toBe(200)
  })

  it('accepts user two with the right password', async () => {
    expect((await health(basic('bob', 'bob-test-password'))).status).toBe(200)
  })

  it('refuses a wrong password', async () => {
    expect((await health(basic('alice', 'bob-test-password'))).status).toBe(401)
  })

  it('refuses an unknown user', async () => {
    expect((await health(basic('carol', 'alice-test-password'))).status).toBe(401)
  })

  it('refuses a non-Basic scheme', async () => {
    expect((await health('Bearer alice-test-password')).status).toBe(401)
  })

  it('refuses malformed base64', async () => {
    expect((await health('Basic !!!not-base64!!!')).status).toBe(401)
  })
})

describe('basic auth on the front end', () => {
  it('returns 401 for / with no credentials', async () => {
    expect((await fetch(`${base}/`)).status).toBe(401)
  })

  it('returns the built index.html for / with valid credentials', async () => {
    const res = await fetch(`${base}/`, { headers: { Authorization: basic('bob', 'bob-test-password') } })
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('<title>fixture</title>')
  })
})
