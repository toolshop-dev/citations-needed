import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// The server holds the WorkOS session, so the dev shell asks it: /api/session answers 200 with a valid
// session and 401 without one. Its Set-Cookie (a refreshed session) is passed on to the browser.
// /login is the sign-in page (served by Vite, so no session is needed to see it). /logout is the server's POST.
// The sign-in form and the password-reset pages post to these with no session, so a signed-out browser must reach them.
// Only these exact POST paths are exempt; GET and every other /api path still need a session.
const SIGN_IN_PATHS = ['/login', '/logout']
const PUBLIC_API_POSTS = [
  '/api/sign-in',
  '/api/sign-in/verify',
  '/api/sign-in/resend',
  '/api/password-reset',
  '/api/password-reset/confirm',
]
// The reset pages are reached with no session. The server serves them before its session gate too (server/src/app.ts).
const RESET_PAGE_PATHS = ['/forgot-password', '/check-your-email', '/set-password']
export const PUBLIC_PAGE_PATHS: readonly string[] = [...SIGN_IN_PATHS, ...RESET_PAGE_PATHS]
// Sec-Fetch-Dest values for what a page loads as a sub-resource, not a navigation.
const ASSET_DESTINATIONS = ['script', 'style', 'font', 'image', 'manifest', 'worker']
// Paths Vite serves as modules and virtual files, or any path whose last segment has a file extension.
const ASSET_PATH_PREFIXES = ['/src/', '/node_modules/', '/@']
const isAssetPath = (pathname: string) =>
  ASSET_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix)) || /\.[A-Za-z0-9]+$/.test(pathname.split('/').pop() ?? '')
const serverOrigin = () => `http://localhost:${process.env.PORT ?? 3000}`

// Vite's own middleware runs after this one, so the shell and its modules need a session too.
const devShellAuth: Plugin = {
  name: 'dev-shell-auth',
  configureServer(server) {
    const origin = serverOrigin()
    server.middlewares.use(async (req, res, next) => {
      const pathname = (req.url ?? '/').split('?')[0]
      if (PUBLIC_PAGE_PATHS.includes(pathname) || (req.method === 'POST' && PUBLIC_API_POSTS.includes(pathname))) return next()
      // Module and asset loads from the page (scripts, styles, fonts, images, manifests, workers) carry no
      // session of their own when the page is signed out. Document loads still need one.
      const dest = req.headers['sec-fetch-dest']
      if (!pathname.startsWith('/api/') && typeof dest === 'string' && ASSET_DESTINATIONS.includes(dest) && isAssetPath(pathname)) {
        return next()
      }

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
      '/logout': { target: serverOrigin() },
    },
  },
})
