import type { SessionService } from '../../src/session.ts'

// Test sessions: the cookie value is the owner key, and the WorkOS ID is wos_<key>. Nothing here calls WorkOS.
export const sessionCookie = (user: { name: string }) => `wos-session=${user.name}`

export function fakeSession(): SessionService {
  return {
    loginUrl: () => 'https://auth.example.test/authorize?provider=authkit&client_id=client_test',
    completeLogin: async (code) => {
      if (code !== 'good-code') throw new Error('bad code')
      return { user: { workosUserId: 'wos_alice', externalId: 'alice' }, sealedSession: 'alice' }
    },
    check: async (sealed) => {
      if (!sealed || !['alice', 'bob'].includes(sealed)) return undefined
      return { user: { workosUserId: `wos_${sealed}`, externalId: sealed } }
    },
    logoutUrl: async (sealed) => (sealed ? 'https://auth.example.test/logout' : undefined),
  }
}
