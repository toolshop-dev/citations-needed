import { afterEach, describe, expect, it, vi } from 'vitest'

async function apiProxy() {
  vi.resetModules()
  const { default: config } = await import('../../web/vite.config.ts')
  const proxy = (config.server?.proxy ?? {}) as Record<string, unknown>
  return proxy['/api']
}

describe('vite dev server /api proxy', () => {
  afterEach(() => {
    delete process.env.PORT
  })

  it('targets port 3000 when PORT is unset', async () => {
    expect(await apiProxy()).toMatchObject({ target: 'http://localhost:3000' })
  })

  it('targets the PORT the server listens on', async () => {
    process.env.PORT = '4010'
    expect(await apiProxy()).toMatchObject({ target: 'http://localhost:4010' })
  })
})

describe('vite dev server sign-in paths', () => {
  async function viteConfig() {
    vi.resetModules()
    return (await import('../../web/vite.config.ts')).default
  }

  it('proxies /logout to the server, and has no /login or /callback proxy (Vite serves the sign-in page)', async () => {
    const proxy = (await viteConfig()).server?.proxy as Record<string, unknown>
    expect(proxy['/logout']).toBeDefined()
    expect(proxy['/login']).toBeUndefined()
    expect(proxy['/callback']).toBeUndefined()
  })

  it('does not put /login behind the dev-shell session check, so the sign-in page is served without a session', async () => {
    const config = await viteConfig()
    const plugin = (config.plugins as Array<{ name?: string; configureServer?: (server: unknown) => void }>).find(
      (p) => p.name === 'dev-shell-auth',
    )
    expect(plugin).toBeDefined()
    let middleware: ((req: unknown, res: unknown, next: () => void) => unknown) | undefined
    plugin?.configureServer?.({ middlewares: { use: (fn: typeof middleware) => (middleware = fn) } })
    const fetchSpy = vi.fn(async () => new Response(null, { status: 401 }))
    vi.stubGlobal('fetch', fetchSpy)
    try {
      const next = vi.fn()
      await middleware?.({ url: '/login' }, { setHeader: vi.fn(), end: vi.fn() }, next)
      expect(next).toHaveBeenCalledTimes(1)
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('vite dev server: the sign-in form can reach /api/sign-in with no session', () => {
  async function devShellMiddleware() {
    vi.resetModules()
    const config = (await import('../../web/vite.config.ts')).default
    const plugin = (config.plugins as Array<{ name?: string; configureServer?: (server: unknown) => void }>).find(
      (p) => p.name === 'dev-shell-auth',
    )
    let middleware: ((req: unknown, res: unknown, next: () => void) => unknown) | undefined
    plugin?.configureServer?.({ middlewares: { use: (fn: typeof middleware) => (middleware = fn) } })
    return middleware!
  }

  // The upstream answers as the server does: /api/session is 401 with no session; /api/sign-in takes the form's POST.
  function fakeUpstream() {
    return vi.fn(async (url: string) =>
      url.endsWith('/api/sign-in') ? new Response('{"status":"ok"}', { status: 200 }) : new Response(null, { status: 401 }),
    )
  }

  async function run(method: string, url: string) {
    const middleware = await devShellMiddleware()
    const upstream = fakeUpstream()
    vi.stubGlobal('fetch', upstream)
    try {
      const res = { statusCode: 200, setHeader: vi.fn(), end: vi.fn() }
      const next = vi.fn()
      await middleware?.({ method, url, headers: {} }, res, next)
      return { res, next, upstream }
    } finally {
      vi.unstubAllGlobals()
    }
  }

  it('POST /api/sign-in with no cookie is passed on to the proxy, not answered 401 by the session check', async () => {
    const { res, next, upstream } = await run('POST', '/api/sign-in')
    expect(next).toHaveBeenCalledTimes(1)
    expect(res.statusCode).toBe(200)
    expect(upstream).not.toHaveBeenCalled()
  })

  it('another /api path with no session is still refused 401 by the session check', async () => {
    const { res, next } = await run('GET', '/api/arguments')
    expect(next).not.toHaveBeenCalled()
    expect(res.statusCode).toBe(401)
  })
})
