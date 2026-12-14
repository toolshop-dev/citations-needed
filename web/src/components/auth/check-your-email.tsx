import { AuthLink, AuthShell } from './auth-shell'

export type CheckYourEmailState = 'ResetLinkRequested'

export function CheckYourEmailScreen(_props: { state: CheckYourEmailState }) {
  return (
    <AuthShell
      heading="Check your email"
      intro="If an account exists for that email address, we’ve sent a password reset link."
    >
      <AuthLink href="/login">Back to sign in</AuthLink>
    </AuthShell>
  )
}
