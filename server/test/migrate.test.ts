import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { promisify } from 'node:util'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const execFileAsync = promisify(execFile)
const serverRoot = path.resolve(import.meta.dirname, '..')
const adminUrl = process.env.TEST_DATABASE_URL

describe.skipIf(!adminUrl)('migrations against an empty database', () => {
  const name = `cn_migrate_${randomUUID().replaceAll('-', '')}`
  let databaseUrl = ''

  const runMigrate = () =>
    execFileAsync(process.execPath, ['--import', 'tsx', 'src/db/migrate.ts'], {
      cwd: serverRoot,
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl,
        AUTH_USER_ONE: 'one',
        AUTH_PASSWORD_ONE: 'password-one',
        AUTH_USER_TWO: 'two',
        AUTH_PASSWORD_TWO: 'password-two',
      },
    })

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: adminUrl })
    await admin.connect()
    await admin.query(`create database ${name}`)
    await admin.end()
    const url = new URL(adminUrl!)
    url.pathname = `/${name}`
    databaseUrl = url.toString()
  })

  afterAll(async () => {
    const admin = new pg.Client({ connectionString: adminUrl })
    await admin.connect()
    await admin.query(`drop database if exists ${name} with (force)`)
    await admin.end()
  })

  it('creates the argument table with its columns, and drops the stub arguments table', { timeout: 30_000 }, async () => {
    await runMigrate()
    const client = new pg.Client({ connectionString: databaseUrl })
    await client.connect()
    try {
      const { rows } = await client.query(
        `select column_name, data_type from information_schema.columns
         where table_schema = 'public' and table_name = 'argument'
         order by ordinal_position`,
      )
      expect(rows).toEqual([
        { column_name: 'id', data_type: 'integer' },
        { column_name: 'owner_id', data_type: 'integer' },
        { column_name: 'title', data_type: 'text' },
        { column_name: 'text', data_type: 'text' },
        { column_name: 'created_at', data_type: 'timestamp with time zone' },
      ])
      const stub = await client.query(
        `select 1 from information_schema.tables where table_schema = 'public' and table_name = 'arguments'`,
      )
      expect(stub.rows).toEqual([])
    } finally {
      await client.end()
    }
  })

  it('leaves the claim table flat: sub_claim_texts is present and parent_id is gone', { timeout: 30_000 }, async () => {
    await runMigrate()
    const client = new pg.Client({ connectionString: databaseUrl })
    await client.connect()
    try {
      const { rows } = await client.query<{ column_name: string }>(
        `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'claim'`,
      )
      const columns = rows.map((r) => r.column_name)
      expect(columns).toContain('sub_claim_texts')
      expect(columns).not.toContain('parent_id')
    } finally {
      await client.end()
    }
  })

  it('runs a second time without error', { timeout: 30_000 }, async () => {
    await expect(runMigrate()).resolves.toBeDefined()
  })
})
