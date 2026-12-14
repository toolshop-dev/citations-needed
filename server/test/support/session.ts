import type { SessionService } from '../../src/session.ts'

// Test sessions: the cookie value is a name, and the WorkOS ID is wos_<name>. Nothing here calls WorkOS.
export const sessionCookie = (user: { name: string }) => `wos-session=${user.name}`

export function fakeSession(): SessionService {
  return {
    signIn: async (email, password) => {
      if (password !== 'good-password') throw new Error('bad password')
      return { user: { workosUserId: 'wos_alice' }, sealedSession: 'alice' }
    },
    check: async (sealed) => {
      if (!sealed || !['alice', 'bob'].includes(sealed)) return undefined
      return { user: { workosUserId: `wos_${sealed}` } }
    },
    logoutUrl: async (sealed) => (sealed ? 'https://auth.example.test/logout' : undefined),
    requestPasswordReset: async () => {},
    resetPassword: async () => {},
  }
}
