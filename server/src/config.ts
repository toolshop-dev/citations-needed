import { fileURLToPath } from 'node:url'

type Env = Record<string, string | undefined>

export type WorkOSConfig = {
  clientId: string
  apiKey: string
  redirectUri: string
  cookiePassword: string
}

export type Config = {
  databaseUrl: string
  workos: WorkOSConfig
  port: number
  webDistDir: string
  // Optional. When unset, the Anthropic SDK reads ANTHROPIC_API_KEY itself.
  anthropicApiKey?: string
}

export function requireEnv(env: Env, name: string): string {
  const value = env[name]
  if (!value) throw new Error(`Missing required environment variable ${name}`)
  return value
}

export function loadWorkOS(env: Env): WorkOSConfig {
  const cookiePassword = requireEnv(env, 'WORKOS_COOKIE_PASSWORD')
  // The SDK seals the session with this password; a short one is refused by the sealing code.
  if (cookiePassword.length < 32) throw new Error('WORKOS_COOKIE_PASSWORD must be at least 32 characters')
  return {
    clientId: requireEnv(env, 'WORKOS_CLIENT_ID'),
    apiKey: requireEnv(env, 'WORKOS_API_KEY'),
    redirectUri: requireEnv(env, 'WORKOS_REDIRECT_URI'),
    cookiePassword,
  }
}

export function loadConfig(env: Env = process.env): Config {
  return {
    databaseUrl: requireEnv(env, 'DATABASE_URL'),
    workos: loadWorkOS(env),
    port: Number(env.PORT || 3000),
    webDistDir:
      env.WEB_DIST_DIR || fileURLToPath(new URL('../../web/dist', import.meta.url)),
    anthropicApiKey: env.ANTHROPIC_API_KEY || undefined,
  }
}
