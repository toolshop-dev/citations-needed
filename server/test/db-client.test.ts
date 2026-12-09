import { describe, expect, it } from 'vitest'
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
