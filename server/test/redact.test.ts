import { afterEach, describe, expect, it, vi } from 'vitest'
import { redact, setKnownSecrets } from '../src/redact.ts'
import { logger, withRequestId } from '../src/log.ts'

afterEach(() => {
  setKnownSecrets([])
  vi.restoreAllMocks()
})

describe('redact', () => {
  it('removes an api_key and a mailto from a URL query', () => {
    const out = redact('GET https://api.openalex.org/works?search=coffee&api_key=abc123secret&mailto=pool@example.test')
    expect(out).not.toContain('abc123secret')
    expect(out).not.toContain('pool@example.test')
    expect(out).toContain('api_key=[redacted]')
    expect(out).toContain('mailto=[redacted]')
  })

  it('removes an apiKey written as a JSON pair', () => {
    expect(redact('{"apiKey":"zz-900-key"}')).toBe('{"apiKey":"[redacted]"}')
  })

  it('removes a Bearer token', () => {
    const out = redact('Authorization: Bearer tok_live_987654')
    expect(out).not.toContain('tok_live_987654')
    expect(out).toContain('Bearer [redacted]')
  })

  it('removes an sk-ant- key', () => {
    const out = redact('provider rejected sk-ant-api03-LEAKED_VALUE-1')
    expect(out).not.toContain('LEAKED_VALUE')
    expect(out).toContain('[redacted]')
  })

  it('removes a session cookie value and keeps the rest of the header', () => {
    expect(redact('cookie: wos-session=sealed.value.here; theme=dark')).toBe('cookie: wos-session=[redacted]; theme=dark')
  })

  it('removes each known secret value it is given, wherever it appears', () => {
    const out = redact('workos said WKEY-PLANTED-42 and cookie WCP-PLANTED-42 were bad', ['WKEY-PLANTED-42', 'WCP-PLANTED-42'])
    expect(out).not.toContain('PLANTED')
  })

  it('removes registered known secrets from later log lines', () => {
    setKnownSecrets(['REGISTERED-KEY-7'])
    const lines: string[] = []
    vi.spyOn(console, 'error').mockImplementation((line: unknown) => lines.push(String(line)))
    withRequestId('req-1', () => logger.error('provider said REGISTERED-KEY-7 is wrong'))
    expect(lines[0]).not.toContain('REGISTERED-KEY-7')
  })

  it('keeps each configured provider secret out of a failure line, however the failure repeats it', () => {
    const secrets = {
      openalex: 'OA-KEY-PLANTED-1',
      anthropic: 'ANTHROPIC-PLANTED-2',
      workosKey: 'WORKOS-KEY-PLANTED-3',
      cookiePassword: 'COOKIE-PASSWORD-PLANTED-4-xxxxxxxxxxxxxxxx',
    }
    setKnownSecrets(Object.values(secrets))
    const lines: string[] = []
    vi.spyOn(console, 'error').mockImplementation((line: unknown) => lines.push(String(line)))
    // Each provider's failure repeats its secret in the message and the body, as a real error can.
    const failure = Object.values(secrets).join(' | ')
    withRequestId('req-2', () => {
      logger.error('OpenAlex call failed', { service: 'openalex', reason: failure, body: failure })
      logger.error('model call failed', { service: 'model', providerMessage: failure })
      logger.error('sign-in failed', { service: 'workos', reason: failure })
    })
    expect(lines).toHaveLength(3)
    for (const value of Object.values(secrets)) expect(lines.join('\n')).not.toContain(value)
  })

  it('leaves ordinary text unchanged', () => {
    const text = 'OpenAlex returned HTTP 400 for the claim about coffee and focus.'
    expect(redact(text)).toBe(text)
  })
})
