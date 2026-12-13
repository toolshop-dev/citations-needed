import { AuthLink, AuthShell } from './auth-shell'

export type SignedOutState = 'AfterSignOut' | 'SessionExpired'

export function SignedOutScreen({ state }: { state: SignedOutState }) {
  return (
    <AuthShell
      heading="Signed out"
      intro={
        state === 'SessionExpired'
          ? 'Your session has expired. Sign in again to continue.'
          : 'You’ve signed out of Citations Needed.'
      }
    >
      <AuthLink href="#/sign-in">Sign in again</AuthLink>
    </AuthShell>
  )
}
