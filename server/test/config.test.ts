import { describe, expect, it } from 'vitest'
import { loadConfig } from '../src/config.ts'

const COOKIE = 'cookie-password-of-at-least-thirty-two-chars'
const complete = {
  DATABASE_URL: 'postgres://app:not-a-real-password@localhost:5432/app',
  WORKOS_CLIENT_ID: 'client_placeholder',
  WORKOS_API_KEY: 'sk_placeholder_key',
  APP_ORIGIN: 'http://localhost:5173',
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

  it('starts with only the keys it reads: no WORKOS_REDIRECT_URI is needed or read', () => {
    const config = loadConfig({ ...complete })
    expect(config.workos.clientId).toBe('client_placeholder')
    expect(config.appOrigin).toBe('http://localhost:5173')
  })

  it('ignores a WORKOS_REDIRECT_URI left in the environment', () => {
    const config = loadConfig({ ...complete, WORKOS_REDIRECT_URI: 'http://elsewhere.test/callback' })
    expect(JSON.stringify(config)).not.toContain('elsewhere.test')
  })

  it('reads the Secure cookie flag from APP_ORIGIN: https gives Secure, http does not', () => {
    expect(loadConfig({ ...complete, APP_ORIGIN: 'https://app.example.test' }).secureCookie).toBe(true)
    expect(loadConfig({ ...complete, APP_ORIGIN: 'HTTPS://app.example.test' }).secureCookie).toBe(true)
    expect(loadConfig(complete).secureCookie).toBe(false)
  })

  it('keeps only the origin of APP_ORIGIN, so a trailing slash or path is dropped', () => {
    expect(loadConfig({ ...complete, APP_ORIGIN: 'https://app.example.test/' }).appOrigin).toBe('https://app.example.test')
  })

  it.each(['localhost:5173', 'javascript:alert(1)', 'mailto:a@b.c'])('refuses APP_ORIGIN %s, which is not an http or https origin, and names APP_ORIGIN without its value', (value) => {
    let message = ''
    try {
      loadConfig({ ...complete, APP_ORIGIN: value })
    } catch (error) {
      message = String(error)
    }
    expect(message).toContain('APP_ORIGIN')
    expect(message).not.toContain(value)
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
      cookiePassword: COOKIE,
    })
  })
})
