import { describe, expect, it } from 'vitest'
import { loadConfig } from '../src/config.ts'

const COOKIE = 'cookie-password-of-at-least-thirty-two-chars'
const complete = {
  DATABASE_URL: 'postgres://app:not-a-real-password@localhost:5432/app',
  WORKOS_CLIENT_ID: 'client_placeholder',
  WORKOS_API_KEY: 'sk_placeholder_key',
  WORKOS_REDIRECT_URI: 'http://localhost:5173/callback',
  WORKOS_COOKIE_PASSWORD: COOKIE,
}

describe('loadConfig', () => {
  for (const name of Object.keys(complete)) {
    it(`refuses to start when ${name} is missing, and names it`, () => {
      const env: Record<string, string | undefined> = { ...complete, [name]: undefined }
      expect(() => loadConfig(env)).toThrow(name)
    })

    it(`refuses to start when ${name} is empty, and names it`, () => {
      expect(() => loadConfig({ ...complete, [name]: '' })).toThrow(name)
    })
  }

  it('refuses a cookie password shorter than 32 characters, and does not print it', () => {
    let message = ''
    try {
      loadConfig({ ...complete, WORKOS_COOKIE_PASSWORD: 'short-secret' })
    } catch (error) {
      message = String(error)
    }
    expect(message).toContain('WORKOS_COOKIE_PASSWORD')
    expect(message).not.toContain('short-secret')
  })

  it('never prints a secret value in the error', () => {
    let message = ''
    try {
      loadConfig({ ...complete, DATABASE_URL: undefined })
    } catch (error) {
      message = String(error)
    }
    expect(message).toContain('DATABASE_URL')
    expect(message).not.toContain(COOKIE)
    expect(message).not.toContain('sk_placeholder_key')
  })

  it('no longer needs the basic-auth variables', () => {
    const config = loadConfig({ ...complete })
    expect(config.workos.clientId).toBe('client_placeholder')
    expect(config.workos.redirectUri).toBe('http://localhost:5173/callback')
  })

  it('defaults PORT to 3000', () => {
    expect(loadConfig(complete).port).toBe(3000)
  })

  it('reads PORT from the environment', () => {
    expect(loadConfig({ ...complete, PORT: '8080' }).port).toBe(8080)
  })

  it('passes ANTHROPIC_API_KEY through when it is set', () => {
    expect(loadConfig({ ...complete, ANTHROPIC_API_KEY: 'placeholder-key' }).anthropicApiKey).toBe('placeholder-key')
  })

  it('leaves anthropicApiKey undefined when ANTHROPIC_API_KEY is not set', () => {
    expect(loadConfig(complete).anthropicApiKey).toBeUndefined()
  })

  it('returns the database URL and the WorkOS settings', () => {
    const config = loadConfig(complete)
    expect(config.databaseUrl).toBe(complete.DATABASE_URL)
    expect(config.workos).toEqual({
      clientId: 'client_placeholder',
      apiKey: 'sk_placeholder_key',
      redirectUri: 'http://localhost:5173/callback',
      cookiePassword: COOKIE,
    })
  })
})
