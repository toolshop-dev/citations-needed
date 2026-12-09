import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { loadUsers } from '../server/src/config.ts'
import { basicAuth } from '../server/src/auth.ts'

const repoRoot = path.resolve(import.meta.dirname, '..')

// Vite's own middleware runs after this one, so the shell and its modules need credentials too.
const devShellAuth: Plugin = {
  name: 'dev-shell-auth',
  configureServer(server) {
    const users = loadUsers(loadEnv(server.config.mode, repoRoot, ''))
    server.middlewares.use(basicAuth(users))
  },
}

export default defineConfig({
  plugins: [react(), tailwindcss(), devShellAuth],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  server: {
    proxy: {
      '/api': { target: `http://localhost:${process.env.PORT ?? 3000}` },
    },
  },
})
