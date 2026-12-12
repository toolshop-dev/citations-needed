import { AuthAlert, AuthField, AuthForm, AuthLink, AuthShell, AuthSubmit } from './auth-shell'

export type ForgotPasswordState =
  | 'Empty'
  | 'Ready'
  | 'EmptyEmail'
  | 'BadEmailFormat'
  | 'TooManyRequests'
  | 'Submitting'
  | 'NetworkOrServiceError'

const INTRO = 'Enter the email address you use to sign in.'

export function ForgotPasswordScreen({ state }: { state: ForgotPasswordState }) {
  const error =
    state === 'EmptyEmail'
      ? 'Enter your email address.'
      : state === 'BadEmailFormat'
        ? 'Enter an email address in the right format.'
        : undefined
  return (
    <AuthShell heading="Forgot password" intro={INTRO}>
      {state === 'TooManyRequests' ? <AuthAlert>Too many requests. Try again in a few minutes.</AuthAlert> : null}
      {state === 'NetworkOrServiceError' ? (
        <AuthAlert>Could not send the reset link. Check your connection and try again.</AuthAlert>
      ) : null}
      <AuthForm busy={state === 'Submitting'}>
        <AuthField
          id="forgot-email"
          label="Email"
          type="email"
          autoComplete="email"
          defaultValue={state === 'Ready' ? 'name@example.com' : undefined}
          error={error}
        />
        <AuthSubmit disabled={state === 'Submitting'}>Send reset link</AuthSubmit>
        <AuthLink>Back to sign in</AuthLink>
      </AuthForm>
    </AuthShell>
  )
}
