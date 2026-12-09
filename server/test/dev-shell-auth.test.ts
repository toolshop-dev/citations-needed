import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

type DevShellPlugin = { configureServer(server: unknown): void }

async function devShellAuth(): Promise<DevShellPlugin> {
  const { default: config } = await import('../../web/vite.config.ts')
  const plugins = (config.plugins ?? []) as { name?: string }[]
  return plugins.find((plugin) => plugin.name === 'dev-shell-auth') as unknown as DevShellPlugin
}

// Runs the plugin's middleware on a real Node server; the next handler stands in for Vite.
async function serveWithDevShell(): Promise<{ server: Server; base: string }> {
  const plugin = await devShellAuth()
  let middleware: (req: IncomingMessage, res: ServerResponse, next: () => void) => void = () => {}
  plugin.configureServer({
    config: { mode: 'development' },
    middlewares: { use: (fn: typeof middleware) => (middleware = fn) },
  })
  const server = createServer((req, res) => middleware(req, res, () => res.end('vite')))
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return { server, base: `http://127.0.0.1:${port}` }
}

const basic = (user: string, password: string) =>
  'Basic ' + Buffer.from(`${user}:${password}`).toString('base64')

const AUTH_ENV = {
  AUTH_USER_ONE: 'alice',
  AUTH_PASSWORD_ONE: 'alice-test-password',
  AUTH_USER_TWO: 'bob',
  AUTH_PASSWORD_TWO: 'bob-test-password',
}

describe('dev shell basic auth', () => {
  let server: Server | undefined
  let previous: Record<string, string | undefined> = {}

  beforeEach(() => {
    previous = Object.fromEntries(Object.keys(AUTH_ENV).map((name) => [name, process.env[name]]))
    Object.assign(process.env, AUTH_ENV)
  })

  afterEach(async () => {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()))
    server = undefined
  })

  async function get(authorization?: string) {
    const started = await serveWithDevShell()
    server = started.server
    return fetch(`${started.base}/`, {
      headers: authorization ? { Authorization: authorization } : {},
    })
  }

  it('dev shell refuses / with no credentials', async () => {
    const res = await get()
    expect(res.status).toBe(401)
    expect(res.headers.get('www-authenticate')).toMatch(/^Basic/)
    expect(await res.text()).toBe('')
  })

  it('dev shell refuses a wrong password and an unknown user', async () => {
    expect((await get(basic('alice', 'bob-test-password'))).status).toBe(401)
    expect((await get(basic('carol', 'alice-test-password'))).status).toBe(401)
  })

  it('dev shell lets valid credentials through for both users', async () => {
    const one = await get(basic('alice', 'alice-test-password'))
    expect(one.status).toBe(200)
    expect(await one.text()).toBe('vite')
    expect((await get(basic('bob', 'bob-test-password'))).status).toBe(200)
  })

  it('dev shell fails closed when AUTH_* is missing', async () => {
    // An empty value shadows the repo-root .env that loadEnv reads (process.env wins) and requireEnv rejects it.
    process.env.AUTH_PASSWORD_TWO = ''
    const plugin = await devShellAuth()
    expect(() =>
      plugin.configureServer({ config: { mode: 'development' }, middlewares: { use() {} } }),
    ).toThrow(/AUTH_PASSWORD_TWO/)
  })
})
