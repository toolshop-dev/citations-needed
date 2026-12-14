// The headless password sign-in: reads the JSON body, and maps a refused or failed WorkOS call to one
// result the route can answer with. Both functions are pure, so they are tested without a network call.
// Only the SDK's class, status and code or error fields are read. The SDK's message text is never read,
// because it can repeat the email or the password.
import { AuthenticationException, RateLimitExceededException } from '@workos-inc/node'

export type SignInFailure =
  | { error: 'invalid_credentials' }
  | { error: 'rate_limited'; retryAfter: number | null }
  | { error: 'unavailable' }
  // The pending token and user ID are what the verification routes need. Each is null when WorkOS sent none.
  | { error: 'email_verification_required'; pendingAuthenticationToken: string | null; userId: string | null }
  | { error: 'not_permitted' }

export type EmailCodeFailure =
  | { error: 'invalid_code' }
  | { error: 'rate_limited'; retryAfter: number | null }
  | { error: 'unavailable' }

export type ResendFailure =
  | { error: 'rate_limited'; retryAfter: number | null }
  | { error: 'invalid_request' }
  | { error: 'unavailable' }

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
  if (reason === 'email_verification_required') return verificationRequired(error)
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

// The pending token and user ID WorkOS sends with email_verification_required. The SDK keeps the token on the
// error and the user on rawData.user; both are read as strings only.
function verificationRequired(error: object): SignInFailure {
  const token = (error as { pendingAuthenticationToken?: unknown }).pendingAuthenticationToken
  const user = (error as { rawData?: { user?: { id?: unknown } } }).rawData?.user
  return {
    error: 'email_verification_required',
    pendingAuthenticationToken: typeof token === 'string' && token !== '' ? token : null,
    userId: typeof user?.id === 'string' && user.id !== '' ? user.id : null,
  }
}

function rateLimited(error: unknown): { error: 'rate_limited'; retryAfter: number | null } | undefined {
  if (error instanceof RateLimitExceededException) return { error: 'rate_limited', retryAfter: saneRetryAfter(error.retryAfter) }
  if (numberField(error, 'status') === 429) return { error: 'rate_limited', retryAfter: null }
  return undefined
}

/**
 * The result for an error thrown by authenticateWithEmailVerification (the code the user typed).
 * INFERRED, not checked against the live API: WorkOS refuses a wrong or expired code with an HTTP 400, and the
 * SDK documents no separate expired-code error, so every 400 is read as invalid_code. A 401 or a client-level
 * code means the app is misconfigured and is unavailable. Anything else, including a network error, is unavailable.
 */
export function classifyVerifyError(error: unknown): EmailCodeFailure {
  if (typeof error !== 'object' || error === null) return { error: 'unavailable' }
  const limit = rateLimited(error)
  if (limit) return limit
  const status = numberField(error, 'status')
  const reason = workosReason(error)
  if (status === 401 || (reason !== undefined && MISCONFIGURED.has(reason))) return { error: 'unavailable' }
  if (status === 400) return { error: 'invalid_code' }
  return { error: 'unavailable' }
}

/**
 * The result for an error thrown by sendVerificationEmail. A WorkOS 429 is rate_limited. Another 4xx (WorkOS answers 404
 * for a user it does not know) is invalid_request, so the caller cannot tell which user exists. A 401 or a client-level
 * code means the app is misconfigured and is unavailable, as in the other classifiers. Anything else is unavailable.
 */
export function classifyResendError(error: unknown): ResendFailure {
  if (typeof error !== 'object' || error === null) return { error: 'unavailable' }
  const limit = rateLimited(error)
  if (limit) return limit
  const status = numberField(error, 'status')
  const reason = workosReason(error)
  if (status === 401 || (reason !== undefined && MISCONFIGURED.has(reason))) return { error: 'unavailable' }
  if (status !== undefined && status >= 400 && status < 500) return { error: 'invalid_request' }
  return { error: 'unavailable' }
}
