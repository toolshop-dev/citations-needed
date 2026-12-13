// The headless password sign-in: reads the JSON body, and maps a refused or failed WorkOS call to one
// result the route can answer with. Both functions are pure, so they are tested without a network call.
// Only the SDK's class, status and code or error fields are read. The SDK's message text is never read,
// because it can repeat the email or the password.
import { AuthenticationException, RateLimitExceededException } from '@workos-inc/node'

export type SignInFailure =
  | { error: 'invalid_credentials' }
  | { error: 'rate_limited'; retryAfter: number | null }
  | { error: 'unavailable' }
  | { error: 'email_verification_required' }
  | { error: 'not_permitted' }

// WorkOS codes that mean the account must sign in another way. Read from OauthException.error and
// AuthenticationException.code (or rawData), per the SDK's error shapes.
const NOT_PERMITTED = new Set(['organization_authentication_methods_required', 'sso_required'])

// OAuth codes that mean the client itself is refused (bad client ID or API key), not the user.
const MISCONFIGURED = new Set(['invalid_client', 'unauthorized_client'])

export type Credentials = { email: string; password: string }

/** The email and password from a parsed JSON body, or undefined when either is missing, empty, or not a string. */
export function readCredentials(body: unknown): Credentials | undefined {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return undefined
  const { email, password } = body as Record<string, unknown>
  if (typeof email !== 'string' || email.trim() === '') return undefined
  if (typeof password !== 'string' || password === '') return undefined
  return { email: email.trim(), password }
}

// The seconds to send in Retry-After. A NaN (an HTTP-date header), a negative, a fractional or an infinite value
// is dropped to null rather than rounded: the caller then gets no wait time at all.
function saneRetryAfter(seconds: number | null | undefined): number | null {
  return typeof seconds === 'number' && Number.isInteger(seconds) && seconds >= 0 ? seconds : null
}

function numberField(value: unknown, field: string): number | undefined {
  const found = (value as Record<string, unknown> | null)?.[field]
  return typeof found === 'number' ? found : undefined
}

// The WorkOS code from the error itself, or from its raw body. Strings only.
function workosReason(error: object): string | undefined {
  const fields = error as { code?: unknown; error?: unknown; rawData?: { code?: unknown; error?: unknown } }
  for (const value of [fields.code, fields.error, fields.rawData?.code, fields.rawData?.error]) {
    if (typeof value === 'string') return value
  }
  return undefined
}

/**
 * The result for an error thrown by authenticateWithPassword. A 400 or 401 that carries none of the
 * documented authentication codes is read as wrong credentials; the wrong-credentials mapping is inferred
 * from the SDK and has not been checked against the live API. Anything else, including a network error,
 * is unavailable.
 */
export function classifySignInError(error: unknown): SignInFailure {
  if (typeof error !== 'object' || error === null) return { error: 'unavailable' }
  const reason = workosReason(error)
  if (reason === 'email_verification_required') return { error: 'email_verification_required' }
  if (error instanceof AuthenticationException) return { error: 'not_permitted' }
  if (reason !== undefined && NOT_PERMITTED.has(reason)) return { error: 'not_permitted' }
  if (error instanceof RateLimitExceededException) return { error: 'rate_limited', retryAfter: saneRetryAfter(error.retryAfter) }
  const status = numberField(error, 'status')
  if (status === 429) return { error: 'rate_limited', retryAfter: null }
  // A 401 or a client-level code means the app is misconfigured (API key or client ID), not that the password
  // was wrong. These map to unavailable so the owner is not told the credentials are bad.
  if (status === 401 || (reason !== undefined && MISCONFIGURED.has(reason))) return { error: 'unavailable' }
  if (status === 400) return { error: 'invalid_credentials' }
  return { error: 'unavailable' }
}
