import { createServer, type Server } from 'node:http'
import type { AddressInfo, Socket } from 'node:net'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createJsonGet, OpenAlexError, type Query } from '../src/openalex/client.ts'
import { setKnownSecrets } from '../src/redact.ts'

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

// Answers one request with the given status and body, then gives the client's error (or the value it returned).
async function failingOpenAlex(status: number, body: string, query: Query = []): Promise<OpenAlexError> {
  const answering = createServer((_req, res) => {
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(body)
  })
  await new Promise<void>((resolve) => answering.listen(0, '127.0.0.1', resolve))
  try {
    const { port } = answering.address() as AddressInfo
    return (await createJsonGet()(`http://127.0.0.1:${port}/works`, query).catch((e: unknown) => e)) as OpenAlexError
  } finally {
    answering.closeAllConnections()
    await new Promise<void>((resolve) => answering.close(() => resolve()))
  }
}

describe('OpenAlex client: a failed answer', () => {
  it('a 400 with a JSON error body throws an OpenAlexError with the status, the service message and error code', async () => {
    const error = await failingOpenAlex(400, JSON.stringify({ error: 'invalid_query', message: 'The filter is not valid.' }))
    expect(error).toBeInstanceOf(OpenAlexError)
    expect(error.status).toBe(400)
    expect(error.serviceCode).toBe('invalid_query')
    expect(error.serviceMessage).toBe('The filter is not valid.')
    expect(error.body).toContain('invalid_query')
  })

  it('keeps the body for logging at no more than 300 characters', async () => {
    const error = await failingOpenAlex(500, 'x'.repeat(1000))
    expect(error.body?.length).toBe(300)
  })

  it('a 500 body that repeats the api_key sent in the request carries [redacted] in its place', async () => {
    const error = await failingOpenAlex(
      500,
      JSON.stringify({ error: 'upstream', message: 'the key secret-key-xyz was refused' }),
      [['search', 'coffee'], ['api_key', 'secret-key-xyz']],
    )
    const carried = [error.message, error.body, error.serviceMessage].join(' ')
    expect(carried).not.toContain('secret-key-xyz')
    expect(error.serviceMessage).toBe('the key [redacted] was refused')
  })
})


describe('OpenAlex client: a mailto echoed in prose', () => {
  it('a 400 body that repeats the configured mailto in prose carries [redacted] in its place', async () => {
    const MAILTO = 'pool-contact@example.test'
    setKnownSecrets([MAILTO])
    try {
      const error = await failingOpenAlex(400, JSON.stringify({ error: 'bad_request', message: `mailto ${MAILTO} is not accepted` }))
      const carried = [error.message, error.body, error.serviceMessage].join(' ')
      expect(carried).not.toContain(MAILTO)
      expect(error.serviceMessage).toBe('mailto [redacted] is not accepted')
    } finally {
      setKnownSecrets([])
    }
  })
})
