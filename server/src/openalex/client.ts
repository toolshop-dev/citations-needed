import { redact } from '../redact.ts'

export const DEFAULT_TIMEOUT_MS = 15_000

export type OpenAlexErrorKind = 'transport' | 'status' | 'parse'

// The most of a service's answer that is kept for the log. Longer answers are cut, so a large body cannot fill it.
export const BODY_LOG_CHARS = 300

/** What the service said about a failed answer. Redacted and cut to BODY_LOG_CHARS before it is kept. */
export type ServiceDetail = { serviceCode?: string; serviceMessage?: string; body?: string }

/**
 * A failed OpenAlex request. The message never includes the request URL, which holds
 * api_key and mailto. The service's own message and code, and the start of its body,
 * are kept for the log only; they are redacted before they are stored here.
 */
export class OpenAlexError extends Error {
  readonly kind: OpenAlexErrorKind
  readonly status?: number
  readonly serviceCode?: string
  readonly serviceMessage?: string
  readonly body?: string

  constructor(kind: OpenAlexErrorKind, message: string, status?: number, detail: ServiceDetail = {}) {
    super(message)
    this.name = 'OpenAlexError'
    this.kind = kind
    this.status = status
    this.serviceCode = detail.serviceCode
    this.serviceMessage = detail.serviceMessage
    this.body = detail.body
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
      // The api_key is redacted from the answer: a service may repeat the request's parameters in its error.
      const apiKeys = query.filter(([key]) => key === 'api_key').map(([, value]) => value)
      const text = redact(await response.text().catch(() => ''), apiKeys)
      throw new OpenAlexError('status', `OpenAlex returned HTTP ${response.status}`, response.status, {
        ...serviceDetail(text),
        body: text.slice(0, BODY_LOG_CHARS),
      })
    }
    try {
      return await response.json()
    } catch (error) {
      throw new OpenAlexError('parse', `could not parse response: ${messageOf(error)}`)
    }
  }
}

// The error code and message of a JSON error body, cut to BODY_LOG_CHARS. Any other body gives nothing.
function serviceDetail(text: string): Pick<ServiceDetail, 'serviceCode' | 'serviceMessage'> {
  try {
    const parsed = JSON.parse(text) as { error?: unknown; message?: unknown }
    const code = typeof parsed.error === 'string' ? parsed.error : undefined
    const message = typeof parsed.message === 'string' ? parsed.message : undefined
    return {
      serviceCode: code?.slice(0, BODY_LOG_CHARS),
      serviceMessage: message?.slice(0, BODY_LOG_CHARS),
    }
  } catch {
    return {}
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
