import { fileURLToPath } from 'node:url'

type Env = Record<string, string | undefined>

export type WorkOSConfig = {
  clientId: string
  apiKey: string
  cookiePassword: string
}

export type Config = {
  databaseUrl: string
  workos: WorkOSConfig
  // The origin the browser uses for the app (APP_ORIGIN, origin only). Sign-out returns to `${appOrigin}/login`.
  appOrigin: string
  // True when APP_ORIGIN is https: the session cookie then carries the Secure flag.
  secureCookie: boolean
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
    cookiePassword,
  }
}

// The error names APP_ORIGIN and never its value, so a bad value is not printed to the log.
function loadAppOrigin(env: Env): string {
  const raw = requireEnv(env, 'APP_ORIGIN')
  try {
    return new URL(raw).origin
  } catch {
    throw new Error('APP_ORIGIN must be an absolute URL, such as http://localhost:5173')
  }
}

export function loadConfig(env: Env = process.env): Config {
  const appOrigin = loadAppOrigin(env)
  return {
    databaseUrl: requireEnv(env, 'DATABASE_URL'),
    workos: loadWorkOS(env),
    appOrigin,
    secureCookie: /^https:/i.test(appOrigin),
    port: Number(env.PORT || 3000),
    webDistDir:
      env.WEB_DIST_DIR || fileURLToPath(new URL('../../web/dist', import.meta.url)),
    anthropicApiKey: env.ANTHROPIC_API_KEY || undefined,
  }
}
