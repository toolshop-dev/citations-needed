import type { SessionService } from '../../src/session.ts'

// Test sessions: the cookie value is a name, and the WorkOS ID is wos_<name>. Nothing here calls WorkOS.
export const sessionCookie = (user: { name: string }) => `wos-session=${user.name}`

export function fakeSession(): SessionService {
  return {
    loginUrl: () => 'https://auth.example.test/authorize?provider=authkit&client_id=client_test',
    completeLogin: async (code) => {
      if (code !== 'good-code') throw new Error('bad code')
      return { user: { workosUserId: 'wos_alice' }, sealedSession: 'alice' }
    },
    signIn: async (email, password) => {
      if (password !== 'good-password') throw new Error('bad password')
      return { user: { workosUserId: 'wos_alice' }, sealedSession: 'alice' }
    },
    verifyEmailCode: async (pendingAuthenticationToken, code) => {
      if (pendingAuthenticationToken !== 'pat_good' || code !== '483206') throw new Error('bad code')
      return { user: { workosUserId: 'wos_alice' }, sealedSession: 'alice' }
    },
    sendVerificationCode: async () => {},
    pendingUserToken: (userId) => `pending-${userId}`,
    pendingUserId: (value) => (value?.startsWith('pending-') ? value.slice('pending-'.length) : undefined),
    check: async (sealed) => {
      if (!sealed || !['alice', 'bob'].includes(sealed)) return undefined
      return { user: { workosUserId: `wos_${sealed}` } }
    },
    logoutUrl: async (sealed) => (sealed ? 'https://auth.example.test/logout' : undefined),
    requestPasswordReset: async () => {},
    resetPassword: async () => {},
  }
}
