import { afterEach, describe, expect, it, vi } from 'vitest'
import { logger, withRequestId } from '../src/log.ts'

const originalEnv = process.env.NODE_ENV

afterEach(() => {
  process.env.NODE_ENV = originalEnv
  vi.restoreAllMocks()
})

// Collects every line the logger writes, whichever console method carries it.
function capture(): string[] {
  const lines: string[] = []
  for (const method of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, method).mockImplementation((line: unknown) => {
      lines.push(String(line))
    })
  }
  return lines
}

describe('logger: production format', () => {
  it('writes one JSON object per line with level, time, msg and requestId', () => {
    process.env.NODE_ENV = 'production'
    const lines = capture()
    withRequestId('req-abc', () => logger.info('request completed', { status: 200 }))
    expect(lines).toHaveLength(1)
    const entry = JSON.parse(lines[0])
    expect(entry.level).toBe('info')
    expect(entry.msg).toBe('request completed')
    expect(entry.requestId).toBe('req-abc')
    expect(entry.status).toBe(200)
    expect(new Date(entry.time).toISOString()).toBe(entry.time)
  })

  it('drops debug lines', () => {
    process.env.NODE_ENV = 'production'
    const lines = capture()
    logger.debug('detailed trace')
    expect(lines).toHaveLength(0)
  })

  it('writes requestId as null outside a request', () => {
    process.env.NODE_ENV = 'production'
    const lines = capture()
    logger.error('startup failed')
    expect(JSON.parse(lines[0]).requestId).toBeNull()
  })
})

describe('logger: other NODE_ENV values', () => {
  it.each(['development', 'staging', undefined])('writes readable text with the same fields when NODE_ENV is %s', (value) => {
    process.env.NODE_ENV = value
    const lines = capture()
    withRequestId('req-abc', () => logger.info('request completed', { status: 200 }))
    expect(lines).toHaveLength(1)
    expect(() => JSON.parse(lines[0])).toThrow()
    expect(lines[0]).toContain('INFO')
    expect(lines[0]).toContain('requestId=req-abc')
    expect(lines[0]).toContain('request completed')
    expect(lines[0]).toContain('status=200')
  })

  it('keeps debug lines when NODE_ENV is development', () => {
    process.env.NODE_ENV = 'development'
    const lines = capture()
    logger.debug('detailed trace')
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('DEBUG')
  })
})
