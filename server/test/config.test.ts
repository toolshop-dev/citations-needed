import { describe, expect, it } from 'vitest'
import { loadConfig } from '../src/config.ts'

const complete = {
  DATABASE_URL: 'postgres://app:not-a-real-password@localhost:5432/app',
  AUTH_USER_ONE: 'alice',
  AUTH_PASSWORD_ONE: 'secret-one-value',
  AUTH_USER_TWO: 'bob',
  AUTH_PASSWORD_TWO: 'secret-two-value',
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

  it('never prints a password value in the error', () => {
    const env = { ...complete, DATABASE_URL: undefined }
    let message = ''
    try {
      loadConfig(env)
    } catch (error) {
      message = String(error)
    }
    expect(message).toContain('DATABASE_URL')
    expect(message).not.toContain('secret-one-value')
    expect(message).not.toContain('secret-two-value')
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

  it('returns both users and the database URL', () => {
    const config = loadConfig(complete)
    expect(config.databaseUrl).toBe(complete.DATABASE_URL)
    expect(config.users.map((u) => u.name)).toEqual(['alice', 'bob'])
  })
})
