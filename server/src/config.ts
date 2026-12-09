import { fileURLToPath } from 'node:url'

type Env = Record<string, string | undefined>

export type AuthUser = { name: string; password: string }

export type Config = {
  databaseUrl: string
  users: AuthUser[]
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

export function loadUsers(env: Env): AuthUser[] {
  const users = [
    { name: requireEnv(env, 'AUTH_USER_ONE'), password: requireEnv(env, 'AUTH_PASSWORD_ONE') },
    { name: requireEnv(env, 'AUTH_USER_TWO'), password: requireEnv(env, 'AUTH_PASSWORD_TWO') },
  ]
  // Two entries with one name would give the config gate and the users table different passwords.
  if (users[0].name === users[1].name) throw new Error('AUTH_USER_ONE and AUTH_USER_TWO must differ')
  return users
}

export function loadConfig(env: Env = process.env): Config {
  return {
    databaseUrl: requireEnv(env, 'DATABASE_URL'),
    users: loadUsers(env),
    port: Number(env.PORT || 3000),
    webDistDir:
      env.WEB_DIST_DIR || fileURLToPath(new URL('../../web/dist', import.meta.url)),
    anthropicApiKey: env.ANTHROPIC_API_KEY || undefined,
  }
}
