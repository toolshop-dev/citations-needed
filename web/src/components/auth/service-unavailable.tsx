import { AuthShell } from './auth-shell'

export type ServiceUnavailableState = 'SignInServiceUnreachable'

export function ServiceUnavailableScreen(_props: { state: ServiceUnavailableState }) {
  return (
    <AuthShell heading="Service unavailable" intro="We couldn’t reach the sign-in service. Try again in a moment." />
  )
}
