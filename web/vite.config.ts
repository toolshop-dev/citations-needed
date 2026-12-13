import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// The server holds the WorkOS session, so the dev shell asks it: /api/session answers 200 with a valid
// session and 401 without one. Its Set-Cookie (a refreshed session) is passed on to the browser.
const SIGN_IN_PATHS = ['/login', '/callback', '/logout']
// The reset pages are reached with no session. The server serves them before its session gate too (server/src/app.ts).
const RESET_PAGE_PATHS = ['/forgot-password', '/check-your-email', '/set-password']
export const PUBLIC_PAGE_PATHS: readonly string[] = [...SIGN_IN_PATHS, ...RESET_PAGE_PATHS]
const serverOrigin = () => `http://localhost:${process.env.PORT ?? 3000}`

// Vite's own middleware runs after this one, so the shell and its modules need a session too.
const devShellAuth: Plugin = {
  name: 'dev-shell-auth',
  configureServer(server) {
    const origin = serverOrigin()
    server.middlewares.use(async (req, res, next) => {
      const pathname = (req.url ?? '/').split('?')[0]
      if (PUBLIC_PAGE_PATHS.includes(pathname)) return next()

      let upstream: Response
      try {
        upstream = await fetch(`${origin}/api/session`, {
          headers: req.headers.cookie ? { cookie: req.headers.cookie } : {},
          redirect: 'manual',
        })
      } catch {
        res.statusCode = 502
        res.end()
        return
      }

      const setCookies = upstream.headers.getSetCookie()
      if (setCookies.length > 0) {
        res.setHeader('Set-Cookie', setCookies)
        // The browser now holds the refreshed session; the proxied request must carry it too, or the
        // server would refresh again with the old one.
        const fresh = /wos-session=([^;]*)/.exec(setCookies[0])?.[1]
        if (fresh) req.headers.cookie = `wos-session=${fresh}`
      }

      if (upstream.status === 200) return next()
      if (pathname.startsWith('/api/')) {
        res.statusCode = 401
        res.end()
        return
      }
      res.statusCode = 302
      res.setHeader('Location', '/login')
      res.end()
    })
  },
}

export default defineConfig({
  plugins: [react(), tailwindcss(), devShellAuth],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  server: {
    proxy: {
      '/api': { target: serverOrigin() },
      '/login': { target: serverOrigin() },
      '/callback': { target: serverOrigin() },
      '/logout': { target: serverOrigin() },
    },
  },
})
