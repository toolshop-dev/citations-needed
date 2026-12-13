import { describe, expect, it } from 'vitest'
import { AuthenticationException, BadRequestException, GenericServerException, RateLimitExceededException } from '@workos-inc/node'
import {
  MIN_PASSWORD_LENGTH,
  MAX_SCORED_CHARACTERS,
  MIN_SCORE,
  classifyResetConfirmError,
  classifyResetRequestError,
  passwordProblem,
  readResetConfirm,
  readResetRequest,
} from '../src/password-reset.ts'

// A password that zxcvbn scores 4 (very strong) and is at least 10 characters long.
const STRONG = 'correct-horse-battery-staple-9Q'

describe('the password rule (criterion 5, real zxcvbn)', () => {
  it('uses a minimum length of 10 and a minimum score of 3', () => {
    expect(MIN_PASSWORD_LENGTH).toBe(10)
    expect(MIN_SCORE).toBe(3)
  })

  it('rejects a password under 10 characters as too_short, even when it is strong', () => {
    expect(passwordProblem('Zq8!vT2#k')).toBe('too_short')
    expect(passwordProblem('')).toBe('too_short')
  })

  it('checks the length before the score: a short common password is too_short, not too_weak', () => {
    expect(passwordProblem('password')).toBe('too_short')
  })

  it('rejects a password of 10 or more characters with a zxcvbn score under 3 as too_weak', () => {
    expect(passwordProblem('password12')).toBe('too_weak')
    expect(passwordProblem('aaaaaaaaaaaa')).toBe('too_weak')
  })

  it('accepts a password of 10 or more characters with a zxcvbn score of 3 or 4', () => {
    expect(passwordProblem(STRONG)).toBeUndefined()
  })

  it('scores at most the first 72 characters, so a very long password cannot make the score slow', () => {
    const start = Date.now()
    expect(passwordProblem('a'.repeat(100_000))).toBe('too_weak')
    expect(passwordProblem(`${STRONG}${'x'.repeat(100_000)}`)).toBeUndefined()
    expect(Date.now() - start).toBeLessThan(5_000)
  })
})

describe('the length rule counts characters, not UTF-16 code units', () => {
  // Five emoji: 5 characters, but 10 UTF-16 code units.
  const FIVE_EMOJI = '\u{1F409}\u{1F984}\u{1F30B}\u{1F3B2}\u{1F680}'
  // Ten emoji: 10 characters, 20 UTF-16 code units. Long enough under the rule.
  const TEN_EMOJI = FIVE_EMOJI.repeat(2)

  it('rejects five emoji (5 characters) as too_short under the 10-character rule', () => {
    expect(passwordProblem(FIVE_EMOJI)).toBe('too_short')
  })

  it('does not reject ten emoji (10 characters) for length', () => {
    expect(passwordProblem(TEN_EMOJI)).not.toBe('too_short')
  })
})

describe('the score is taken from the same 72-character prefix the web scores', () => {
  it('pins MAX_SCORED_CHARACTERS to 72', () => {
    expect(MAX_SCORED_CHARACTERS).toBe(72)
  })

  it('rejects a 72-character weak prefix followed by a strong tail as too_weak', () => {
    expect(passwordProblem(`${'a'.repeat(72)}${STRONG}`)).toBe('too_weak')
  })
})

describe('readResetRequest (criterion 2 input)', () => {
  it('reads a trimmed email from a JSON object', () => {
    expect(readResetRequest({ email: '  owner@example.test ' })).toEqual({ email: 'owner@example.test' })
  })

  it('returns undefined for a missing, empty or non-string email, or a non-object body', () => {
    for (const body of [undefined, null, [], 'x', {}, { email: '' }, { email: '   ' }, { email: 12 }]) {
      expect(readResetRequest(body), JSON.stringify(body)).toBeUndefined()
    }
  })
})

describe('readResetConfirm (criterion 5 input)', () => {
  it('reads a token and a new password from a JSON object, without trimming the password', () => {
    expect(readResetConfirm({ token: 'tok_1', newPassword: ' spaced password ' })).toEqual({
      token: 'tok_1',
      newPassword: ' spaced password ',
    })
  })

  it('returns undefined when the token or the password is missing, empty or not a string', () => {
    for (const body of [undefined, [], {}, { token: 'x' }, { newPassword: 'x' }, { token: '', newPassword: 'x' }, { token: 'x', newPassword: '' }, { token: 1, newPassword: 'x' }]) {
      expect(readResetConfirm(body), JSON.stringify(body)).toBeUndefined()
    }
  })
})

describe('classifyResetRequestError (criterion 2: the same answer for existing and unknown accounts)', () => {
  it('maps a WorkOS rate limit to rate_limited, with its retryAfter', () => {
    const error = new RateLimitExceededException('slow down', 'req_1', 30)
    expect(classifyResetRequestError(error)).toEqual({ error: 'rate_limited', retryAfter: 30 })
  })

  it('maps a 429 with no wait to rate_limited with null', () => {
    expect(classifyResetRequestError(Object.assign(new Error('x'), { status: 429 }))).toEqual({ error: 'rate_limited', retryAfter: null })
  })

  it('maps a 400 or 404 (WorkOS has no such account) to no_account, which the route answers as sent', () => {
    expect(classifyResetRequestError(new BadRequestException({ message: 'SDK message text', requestID: 'req_2' }))).toEqual({ error: 'no_account' })
    expect(classifyResetRequestError(Object.assign(new Error('no user'), { status: 404 }))).toEqual({ error: 'no_account' })
  })

  it('maps a server error, a network error or an unknown error to unavailable', () => {
    expect(classifyResetRequestError(new GenericServerException(500, 'SDK message text', {}, 'req_3'))).toEqual({ error: 'unavailable' })
    expect(classifyResetRequestError(new Error('socket hang up'))).toEqual({ error: 'unavailable' })
    expect(classifyResetRequestError('not an error')).toEqual({ error: 'unavailable' })
  })
})

describe('classifyResetConfirmError (criterion 3 and the expired or used link)', () => {
  it('maps a 400 from WorkOS (the token is rejected) to expired_or_used_link', () => {
    expect(classifyResetConfirmError(new BadRequestException({ message: 'SDK message text', requestID: 'req_4' }))).toEqual({ error: 'expired_or_used_link' })
    expect(classifyResetConfirmError(Object.assign(new Error('bad token'), { status: 400 }))).toEqual({ error: 'expired_or_used_link' })
  })

  it('maps a 429 to rate_limited', () => {
    expect(classifyResetConfirmError(new RateLimitExceededException('slow down', 'req_5', 12))).toEqual({ error: 'rate_limited', retryAfter: 12 })
  })

  it('maps a 401 (misconfigured client) and a server error to unavailable', () => {
    expect(classifyResetConfirmError(new AuthenticationException(401, {} as never, 'req_6'))).toEqual({ error: 'unavailable' })
    expect(classifyResetConfirmError(new GenericServerException(500, 'SDK message text', {}, 'req_7'))).toEqual({ error: 'unavailable' })
    expect(classifyResetConfirmError(new Error('timeout'))).toEqual({ error: 'unavailable' })
  })
})
