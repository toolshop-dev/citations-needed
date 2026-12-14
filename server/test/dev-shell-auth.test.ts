import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

type DevShellPlugin = { configureServer(server: unknown): void }

async function devShellAuth(): Promise<DevShellPlugin> {
  const { default: config } = await import('../../web/vite.config.ts')
  const plugins = (config.plugins ?? []) as { name?: string }[]
  return plugins.find((plugin) => plugin.name === 'dev-shell-auth') as unknown as DevShellPlugin
}

// A fake server answers /api/session: 200 for the valid cookie, a refreshed cookie for the expired one.
function fakeUpstream(): Promise<{ server: Server; port: number }> {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      if (req.url !== '/api/session') return res.end()
      const cookie = req.headers.cookie ?? ''
      if (cookie.includes('wos-session=valid')) {
        res.statusCode = 200
        return res.end('{}')
      }
      if (cookie.includes('wos-session=expired')) {
        res.setHeader('Set-Cookie', 'wos-session=refreshed; Path=/; HttpOnly')
        res.statusCode = 200
        return res.end('{}')
      }
      res.statusCode = 401
      res.end()
    })
    server.listen(0, '127.0.0.1', () => resolve({ server, port: (server.address() as AddressInfo).port }))
  })
}

// Runs the plugin's middleware on a real Node server; the next handler stands in for Vite.
async function serveWithDevShell(): Promise<{ server: Server; base: string }> {
  const plugin = await devShellAuth()
  let middleware: (req: IncomingMessage, res: ServerResponse, next: () => void) => void = () => {}
  plugin.configureServer({ middlewares: { use: (fn: typeof middleware) => (middleware = fn) } })
  const server = createServer((req, res) => {
    void Promise.resolve(middleware(req, res, () => res.end('vite')))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return { server, base: `http://127.0.0.1:${port}` }
}

describe('dev shell session gate', () => {
  let upstream: { server: Server; port: number }
  let shell: Server | undefined
  let previousPort: string | undefined

  beforeEach(async () => {
    upstream = await fakeUpstream()
    previousPort = process.env.PORT
    process.env.PORT = String(upstream.port)
  })

  afterEach(async () => {
    process.env.PORT = previousPort
    await new Promise<void>((resolve) => (shell ? shell.close(() => resolve()) : resolve()))
    await new Promise<void>((resolve) => upstream.server.close(() => resolve()))
    shell = undefined
  })

  async function get(pathname: string, cookie?: string, headers: Record<string, string> = {}) {
    const started = await serveWithDevShell()
    shell = started.server
    return fetch(`${started.base}${pathname}`, {
      redirect: 'manual',
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...headers },
    })
  }

  it('sends the shell to the sign-in page without a session', async () => {
    const res = await get('/')
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/login')
  })

  it('refuses API requests without a session with 401', async () => {
    expect((await get('/api/arguments')).status).toBe(401)
  })

  it('lets the sign-in paths through to the server', async () => {
    const res = await get('/login')
    expect(await res.text()).toBe('vite')
  })

  it('lets a valid session through to Vite', async () => {
    const res = await get('/', 'wos-session=valid')
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('vite')
  })

  it('passes a refreshed session cookie on to the browser', async () => {
    const res = await get('/', 'wos-session=expired')
    expect(res.status).toBe(200)
    expect(res.headers.get('set-cookie')).toContain('wos-session=refreshed')
  })

  it('lets the reset pages through to Vite with no session', async () => {
    for (const pathname of ['/forgot-password', '/check-your-email', '/set-password?token=tok_abc']) {
      const res = await get(pathname)
      expect(res.status, pathname).toBe(200)
      expect(await res.text(), pathname).toBe('vite')
    }
  })

  it('lets Vite module and asset loads through with no session', async () => {
    for (const dest of ['script', 'style', 'font', 'image', 'manifest', 'worker']) {
      const res = await get('/src/main.tsx', undefined, { 'Sec-Fetch-Dest': dest })
      expect(res.status, dest).toBe(200)
      expect(await res.text(), dest).toBe('vite')
    }
  })

  it('lets asset loads for files and Vite paths through with no session', async () => {
    for (const pathname of ['/src/main.tsx', '/node_modules/.vite/deps/react.js', '/@vite/client', '/assets/app.js']) {
      const res = await get(pathname, undefined, { 'Sec-Fetch-Dest': 'script' })
      expect(res.status, pathname).toBe(200)
      expect(await res.text(), pathname).toBe('vite')
    }
  })

  it('sends a script load for a non-asset path to sign-in with no session', async () => {
    const res = await get('/bookmarks', undefined, { 'Sec-Fetch-Dest': 'script' })
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/login')
  })

  it('sends an image load for a non-asset path to sign-in with no session', async () => {
    const res = await get('/bookmarks', undefined, { 'Sec-Fetch-Dest': 'image' })
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/login')
  })

  it('still sends a document request for a module path to sign-in with no session', async () => {
    const res = await get('/src/main.tsx', undefined, { 'Sec-Fetch-Dest': 'document' })
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/login')
  })

  it('pins the dev shell public list to the server gate list: the same three reset paths', async () => {
    const { PUBLIC_PAGE_PATHS } = await import('../../web/vite.config.ts')
    const { RESET_PAGE_PATHS } = await import('../src/app.ts')
    expect([...PUBLIC_PAGE_PATHS]).toEqual(expect.arrayContaining([...RESET_PAGE_PATHS]))
    expect([...PUBLIC_PAGE_PATHS]).toEqual(expect.arrayContaining(['/login', '/callback', '/logout']))
    expect(PUBLIC_PAGE_PATHS.filter((p) => (RESET_PAGE_PATHS as readonly string[]).includes(p)).sort()).toEqual([...RESET_PAGE_PATHS].sort())
  })
})
