import { AuthShell } from './auth-shell'

export type AccountNotAvailableState = 'AccountNotPermitted'

export function AccountNotAvailableScreen(_props: { state: AccountNotAvailableState }) {
  return <AuthShell heading="Account not available" intro="This account can’t use Citations Needed." />
}
