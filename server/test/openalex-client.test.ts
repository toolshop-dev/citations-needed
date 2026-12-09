import { createServer, type Server } from 'node:http'
import type { AddressInfo, Socket } from 'node:net'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createJsonGet, OpenAlexError } from '../src/openalex/client.ts'

let server: Server
let sockets: Socket[]
let base: string

beforeEach(async () => {
  sockets = []
  // Accepts connections and never answers.
  server = createServer(() => {})
  server.on('connection', (socket) => sockets.push(socket))
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterEach(async () => {
  for (const socket of sockets) socket.destroy()
  await new Promise<void>((resolve) => server.close(() => resolve()))
})

describe('OpenAlex client', () => {
  it('a connection that never answers fails within the configured timeout with a transport error', async () => {
    const get = createJsonGet(300)
    const started = Date.now()
    const error = await get(`${base}/works`, []).catch((e: unknown) => e)
    const elapsed = Date.now() - started
    expect(error).toBeInstanceOf(OpenAlexError)
    expect((error as OpenAlexError).kind).toBe('transport')
    expect(elapsed, `took ${elapsed} ms`).toBeLessThan(3000)
  })

  it('a transport error does not carry the request URL or its api_key', async () => {
    const get = createJsonGet(300)
    const error = (await get('http://127.0.0.1:1/works', [
      ['api_key', 'secret-key-123'],
      ['mailto', 'pool@example.test'],
    ]).catch((e: unknown) => e)) as OpenAlexError
    expect(error.kind).toBe('transport')
    expect(error.message).not.toContain('secret-key-123')
    expect(error.message).not.toContain('pool@example.test')
    expect(error.message).not.toContain('127.0.0.1:1')
  })
})
