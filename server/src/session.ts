// The WorkOS AuthKit session: the sign-in URL, the code exchange, and the check of a sealed session
// cookie. Only this file and auth.ts know the SDK's shape. The SDK is passed in as userManagement,
// so tests can supply a fake without a network call.
import type { WorkOS } from '@workos-inc/node'

export const SESSION_COOKIE = 'wos-session'

export type UserManagement = Pick<
  WorkOS['userManagement'],
  | 'getAuthorizationUrl'
  | 'authenticateWithCode'
  | 'authenticateWithPassword'
  | 'authenticateWithEmailVerification'
  | 'sendVerificationEmail'
  | 'loadSealedSession'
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

  return {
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
