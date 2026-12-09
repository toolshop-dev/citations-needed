import { afterEach, describe, expect, it, vi } from 'vitest'

async function apiProxy() {
  vi.resetModules()
  const { default: config } = await import('../../web/vite.config.ts')
  return (config.server?.proxy as Record<string, unknown>)['/api']
}

describe('vite dev server /api proxy', () => {
  afterEach(() => {
    delete process.env.PORT
  })

  it('targets port 3000 when PORT is unset', async () => {
    expect(await apiProxy()).toMatchObject({ target: 'http://localhost:3000' })
  })

  it('targets the PORT the server listens on', async () => {
    process.env.PORT = '4010'
    expect(await apiProxy()).toMatchObject({ target: 'http://localhost:4010' })
  })
})
