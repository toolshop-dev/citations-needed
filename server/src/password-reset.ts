// The password reset routes' pure parts: the rule a new password must meet, the reading of each request body,
// and the mapping of a refused or failed WorkOS call to one answer. Nothing here makes a network call, so the
// tests run without WorkOS. Like sign-in.ts, only the SDK's class, status and code fields are read, never its
// message text, and the password and the email are never logged from here.
import zxcvbn from 'zxcvbn'
import { RateLimitExceededException } from '@workos-inc/node'

export const MIN_PASSWORD_LENGTH = 10
export const MIN_SCORE = 3
// zxcvbn takes time that grows fast with the length of its input (about 10 s for 1,000 characters), so only this many
// leading characters are scored. The length rule still applies to the whole password. The web uses the same cap
// (web/src/lib/password-strength.ts); a test on each side pins it to 72.
export const MAX_SCORED_CHARACTERS = 72

export type PasswordProblem = 'too_short' | 'too_weak'

/**
 * The reason a new password is refused, or undefined when it is accepted. The length is checked first, so a
 * short password is too_short whatever its score. The score is zxcvbn's, from 0 to 4; the rule is 3 or more.
 */
export function passwordProblem(password: string): PasswordProblem | undefined {
  if (Array.from(password).length < MIN_PASSWORD_LENGTH) return 'too_short'
  if (zxcvbn(Array.from(password).slice(0, MAX_SCORED_CHARACTERS).join('')).score < MIN_SCORE) return 'too_weak'
  return undefined
}

export type ResetRequest = { email: string }

/** The email from a parsed JSON body, trimmed, or undefined when it is missing, empty or not a string. */
export function readResetRequest(body: unknown): ResetRequest | undefined {
  if (!isRecord(body)) return undefined
  const { email } = body
  if (typeof email !== 'string' || email.trim() === '') return undefined
  return { email: email.trim() }
}

export type ResetConfirm = { token: string; newPassword: string }

/** The token and new password from a parsed JSON body, or undefined when either is missing, empty or not a string. */
export function readResetConfirm(body: unknown): ResetConfirm | undefined {
  if (!isRecord(body)) return undefined
  const { token, newPassword } = body
  if (typeof token !== 'string' || token === '') return undefined
  if (typeof newPassword !== 'string' || newPassword === '') return undefined
  return { token, newPassword }
}

export type ResetRequestOutcome =
  // WorkOS has no account for this email. The route answers it exactly as a sent link, so the answer does not reveal the account.
  | { error: 'no_account' }
  | { error: 'rate_limited'; retryAfter: number | null }
  | { error: 'unavailable' }

export type ResetConfirmOutcome =
  | { error: 'expired_or_used_link' }
  | { error: 'rate_limited'; retryAfter: number | null }
  | { error: 'unavailable' }

// The seconds to send in Retry-After: a whole number of seconds, or null when WorkOS gave none that is usable.
function saneRetryAfter(seconds: unknown): number | null {
  return typeof seconds === 'number' && Number.isInteger(seconds) && seconds >= 0 ? seconds : null
}

function statusOf(error: unknown): number | undefined {
  const status = isRecord(error) ? error.status : undefined
  return typeof status === 'number' ? status : undefined
}

/**
 * The result for an error thrown by createPasswordReset. A 400 or 404 means WorkOS does not know the email, which is
 * not an error the caller may see. A 429 is a rate limit. Anything else is unavailable.
 */
export function classifyResetRequestError(error: unknown): ResetRequestOutcome {
  if (error instanceof RateLimitExceededException) return { error: 'rate_limited', retryAfter: saneRetryAfter(error.retryAfter) }
  const status = statusOf(error)
  if (status === 429) return { error: 'rate_limited', retryAfter: null }
  if (status === 400 || status === 404) return { error: 'no_account' }
  return { error: 'unavailable' }
}

/**
 * The result for an error thrown by resetPassword. WorkOS answers a 400 when it rejects the token (expired, or
 * already used). That mapping is inferred from the SDK, not checked against the live API. Anything else,
 * including a misconfigured client and a network error, is unavailable.
 */
export function classifyResetConfirmError(error: unknown): ResetConfirmOutcome {
  if (error instanceof RateLimitExceededException) return { error: 'rate_limited', retryAfter: saneRetryAfter(error.retryAfter) }
  const status = statusOf(error)
  if (status === 429) return { error: 'rate_limited', retryAfter: null }
  if (status === 400) return { error: 'expired_or_used_link' }
  return { error: 'unavailable' }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
