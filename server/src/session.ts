// The WorkOS AuthKit session: the sign-in URL, the code exchange, and the check of a sealed session
// cookie. Only this file and auth.ts know the SDK's shape. The SDK is passed in as userManagement,
// so tests can supply a fake without a network call.
import { createHmac, timingSafeEqual } from 'node:crypto'
import type { WorkOS } from '@workos-inc/node'

export const SESSION_COOKIE = 'wos-session'
// Set by a 403 email_verification_required: the WorkOS user ID the resend route may send a code to.
export const PENDING_COOKIE = 'wos-pending'

export type UserManagement = Pick<
  WorkOS['userManagement'],
  | 'getAuthorizationUrl'
  | 'authenticateWithCode'
  | 'authenticateWithPassword'
  | 'authenticateWithEmailVerification'
  | 'sendVerificationEmail'
  | 'loadSealedSession'
  | 'createPasswordReset'
  | 'resetPassword'
>

export type SessionUser = { workosUserId: string }

export type SessionCheck = {
  user: SessionUser
  // Set when the access token was refreshed: the caller must send this cookie back.
  sealedSession?: string
}

export type SessionService = {
  loginUrl(): string
  completeLogin(code: string): Promise<{ user: SessionUser; sealedSession: string }>
  // The headless password sign-in. Throws the SDK's error on refusal; sign-in.ts maps it.
  signIn(email: string, password: string): Promise<{ user: SessionUser; sealedSession: string }>
  // The second step of a sign-in that WorkOS holds for email verification. Throws the SDK's error on refusal.
  verifyEmailCode(pendingAuthenticationToken: string, code: string): Promise<{ user: SessionUser; sealedSession: string }>
  // Sends WorkOS's verification email again. Throws the SDK's error on refusal.
  sendVerificationCode(userId: string): Promise<void>
  // The wos-pending cookie value for a WorkOS user ID: the ID, then an HMAC over it keyed from the cookie password.
  pendingUserToken(userId: string): string
  // The user ID a wos-pending value was made for, or undefined when there is no value or its MAC does not match.
  pendingUserId(value: string | undefined): string | undefined
  // Asks WorkOS to email a reset link. Throws the SDK's error; password-reset.ts maps it. WorkOS does not say whether
  // the account exists when it sends, so the route answers the same either way.
  requestPasswordReset(email: string): Promise<void>
  // Sets the password with the token from the emailed link. Throws the SDK's error; password-reset.ts maps it.
  resetPassword(token: string, newPassword: string): Promise<void>
  // undefined when there is no cookie, or the session cannot be authenticated or refreshed.
  check(sealedSession: string | undefined): Promise<SessionCheck | undefined>
  // The URL that ends the WorkOS session, or undefined when the cookie holds no session.
  logoutUrl(sealedSession: string | undefined, returnTo: string): Promise<string | undefined>
}

type Options = {
  userManagement: UserManagement
  clientId: string
  redirectUri: string
  cookiePassword: string
}

export function createSessionService({ userManagement, clientId, redirectUri, cookiePassword }: Options): SessionService {
  // Sign-up is not offered here: the authorization URL has no sign-up screen hint, and the
  // WorkOS environment has public sign-up turned off. Accounts are created by the owner.
  const toUser = (user: { id: string }): SessionUser => ({ workosUserId: user.id })
  // The MAC key is derived from the cookie password, so a value cannot be made without it.
  const pendingKey = createHmac('sha256', cookiePassword).update('wos-pending-user').digest()
  const pendingMac = (payload: string) => createHmac('sha256', pendingKey).update(payload).digest('base64url')

  return {
    pendingUserToken(userId) {
      const payload = Buffer.from(userId, 'utf8').toString('base64url')
      return `${payload}.${pendingMac(payload)}`
    },

    pendingUserId(value) {
      if (!value) return undefined
      const dot = value.indexOf('.')
      if (dot <= 0) return undefined
      const payload = value.slice(0, dot)
      const mac = Buffer.from(value.slice(dot + 1))
      const expected = Buffer.from(pendingMac(payload))
      if (mac.length !== expected.length || !timingSafeEqual(mac, expected)) return undefined
      return Buffer.from(payload, 'base64url').toString('utf8') || undefined
    },

    loginUrl() {
      return userManagement.getAuthorizationUrl({ provider: 'authkit', redirectUri, clientId })
    },

    async completeLogin(code) {
      const result = await userManagement.authenticateWithCode({
        clientId,
        code,
        session: { sealSession: true, cookiePassword },
      })
      if (!result.sealedSession) throw new Error('WorkOS returned no sealed session')
      return { user: toUser(result.user), sealedSession: result.sealedSession }
    },

    async signIn(email, password) {
      const result = await userManagement.authenticateWithPassword({
        clientId,
        email,
        password,
        session: { sealSession: true, cookiePassword },
      })
      if (!result.sealedSession) throw new Error('WorkOS returned no sealed session')
      return { user: toUser(result.user), sealedSession: result.sealedSession }
    },

    async verifyEmailCode(pendingAuthenticationToken, code) {
      const result = await userManagement.authenticateWithEmailVerification({
        clientId,
        code,
        pendingAuthenticationToken,
        session: { sealSession: true, cookiePassword },
      })
      if (!result.sealedSession) throw new Error('WorkOS returned no sealed session')
      return { user: toUser(result.user), sealedSession: result.sealedSession }
    },

    async sendVerificationCode(userId) {
      await userManagement.sendVerificationEmail({ userId })
    },

    async requestPasswordReset(email) {
      await userManagement.createPasswordReset({ email })
    },

    async resetPassword(token, newPassword) {
      await userManagement.resetPassword({ token, newPassword })
    },

    async check(sealedSession) {
      if (!sealedSession) return undefined
      const session = userManagement.loadSealedSession({ sessionData: sealedSession, cookiePassword })
      const current = await session.authenticate()
      if (current.authenticated) return { user: toUser(current.user) }
      const refreshed = await session.refresh()
      if (!refreshed.authenticated || !refreshed.sealedSession) return undefined
      return { user: toUser(refreshed.user), sealedSession: refreshed.sealedSession }
    },

    async logoutUrl(sealedSession, returnTo) {
      if (!sealedSession) return undefined
      const session = userManagement.loadSealedSession({ sessionData: sealedSession, cookiePassword })
      return session.getLogoutUrl({ returnTo })
    },
  }
}
