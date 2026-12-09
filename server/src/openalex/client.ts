export const DEFAULT_TIMEOUT_MS = 15_000

export type OpenAlexErrorKind = 'transport' | 'status' | 'parse'

/**
 * A failed OpenAlex request. The message never includes the request URL, which holds
 * api_key and mailto.
 */
export class OpenAlexError extends Error {
  readonly kind: OpenAlexErrorKind
  readonly status?: number

  constructor(kind: OpenAlexErrorKind, message: string, status?: number) {
    super(message)
    this.name = 'OpenAlexError'
    this.kind = kind
    this.status = status
  }
}

export type Query = ReadonlyArray<readonly [string, string]>

/** HTTP layer seam. Production uses createJsonGet; tests inject a fake. */
export type JsonGet = (url: string, query: Query) => Promise<unknown>

/** Returns a JsonGet that gives up after timeoutMs, covering connect and response. */
export function createJsonGet(timeoutMs: number = DEFAULT_TIMEOUT_MS): JsonGet {
  return async (url, query) => {
    const target = new URL(url)
    for (const [key, value] of query) target.searchParams.append(key, value)

    let response: Response
    try {
      response = await fetch(target, {
        headers: { 'user-agent': 'openalex-adapter' },
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (error) {
      throw new OpenAlexError('transport', `transport error: ${messageOf(error)}`)
    }
    if (!response.ok) {
      throw new OpenAlexError('status', `OpenAlex returned HTTP ${response.status}`, response.status)
    }
    try {
      return await response.json()
    } catch (error) {
      throw new OpenAlexError('parse', `could not parse response: ${messageOf(error)}`)
    }
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
