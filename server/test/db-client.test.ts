import { describe, expect, it, vi } from 'vitest'
import { createDatabase } from '../src/db/client.ts'

describe('database pool', () => {
  it('survives an idle connection error from Postgres', () => {
    const { pool } = createDatabase('postgres://app:closed-port-test@127.0.0.1:1/app')
    try {
      expect(() => pool.emit('error', new Error('terminating connection due to administrator command'))).not.toThrow()
    } finally {
      void pool.end()
    }
  })
})

describe('database pool: logging an idle connection error', () => {
  it('logs the event through the logger for the postgres service, without the error message', () => {
    const lines: string[] = []
    const spy = vi.spyOn(console, 'error').mockImplementation((line: unknown) => {
      lines.push(String(line))
    })
    const { pool } = createDatabase('postgres://app:closed-port-test@127.0.0.1:1/app')
    try {
      pool.emit('error', new Error('terminating connection PLANTED-DETAIL-9 for app'))
      expect(lines).toHaveLength(1)
      expect(lines[0]).toContain('service=postgres')
      expect(lines[0]).toContain('Postgres connection error')
      expect(lines[0]).not.toContain('PLANTED-DETAIL-9')
    } finally {
      spy.mockRestore()
      void pool.end()
    }
  })
})
