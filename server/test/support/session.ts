import type { SessionService } from '../../src/session.ts'

// Test sessions: the cookie value is the account's name, and the account's email is <name>@example.test.
// The WorkOS ID is wos_<name>. Nothing here calls WorkOS.
export const emailOf = (name: string) => `${name}@example.test`

export const sessionCookie = (user: { name: string }) => `wos-session=${user.name}`

export function fakeSession(): SessionService {
  return {
    loginUrl: () => 'https://auth.example.test/authorize?provider=authkit&client_id=client_test',
    completeLogin: async (code) => {
      if (code !== 'good-code') throw new Error('bad code')
      return { user: { workosUserId: 'wos_alice', email: emailOf('alice'), emailVerified: true }, sealedSession: 'alice' }
    },
    check: async (sealed) => {
      if (!sealed || !['alice', 'bob'].includes(sealed)) return undefined
      return { user: { workosUserId: `wos_${sealed}`, email: emailOf(sealed), emailVerified: true } }
    },
    logoutUrl: async (sealed) => (sealed ? 'https://auth.example.test/logout' : undefined),
  }
}
