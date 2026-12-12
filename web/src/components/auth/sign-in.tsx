import { AuthAlert, AuthField, AuthForm, AuthLink, AuthShell, AuthSubmit } from './auth-shell'

export type SignInState =
  | 'Empty'
  | 'EmailFocused'
  | 'Ready'
  | 'PasswordFocused'
  | 'ForgotPasswordLinkFocused'
  | 'SignInButtonFocused'
  | 'EmptyEmail'
  | 'EmptyPassword'
  | 'BothFieldsEmpty'
  | 'BadEmailFormat'
  | 'WrongEmailOrPassword'
  | 'TooManyAttempts'
  | 'Submitting'
  | 'NetworkOrServiceError'

const ALERT_ID = 'sign-in-alert'

export function SignInScreen({ state }: { state: SignInState }) {
  const emailError =
    state === 'EmptyEmail' || state === 'BothFieldsEmpty'
      ? 'Enter your email address.'
      : state === 'BadEmailFormat'
        ? 'Enter an email address in the right format.'
        : undefined
  const passwordError = state === 'EmptyPassword' || state === 'BothFieldsEmpty' ? 'Enter your password.' : undefined
  const wrong = state === 'WrongEmailOrPassword'
  const ready = state === 'Ready'

  return (
    <AuthShell heading="Sign in">
      {wrong ? <AuthAlert id={ALERT_ID}>Email or password is not right</AuthAlert> : null}
      {state === 'TooManyAttempts' ? <AuthAlert>Too many attempts. Try again in a few minutes.</AuthAlert> : null}
      {state === 'NetworkOrServiceError' ? (
        <AuthAlert>Could not sign in. Check your connection and try again.</AuthAlert>
      ) : null}
      <AuthForm busy={state === 'Submitting'}>
        <AuthField
          id="sign-in-email"
          label="Email"
          type="email"
          autoComplete="email"
          autoFocus={state === 'EmailFocused'}
          defaultValue={ready ? 'name@example.com' : undefined}
          error={emailError}
          invalid={wrong}
          describedBy={wrong ? ALERT_ID : undefined}
        />
        <AuthField
          id="sign-in-password"
          label="Password"
          type="password"
          autoComplete="current-password"
          autoFocus={state === 'PasswordFocused'}
          defaultValue={ready ? 'correct-horse-battery' : undefined}
          error={passwordError}
          invalid={wrong}
          describedBy={wrong ? ALERT_ID : undefined}
        />
        {state === 'TooManyAttempts' ? <p className="text-[12px] text-parchment-muted-ink">Try again in 02:14</p> : null}
        <AuthLink autoFocus={state === 'ForgotPasswordLinkFocused'}>Forgot password?</AuthLink>
        <AuthSubmit disabled={state === 'Submitting'} autoFocus={state === 'SignInButtonFocused'}>
          Sign in
        </AuthSubmit>
      </AuthForm>
    </AuthShell>
  )
}
