import { useState, type KeyboardEvent } from 'react'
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

// The form-level message a sign-in answer shows. wrong marks both fields invalid.
export type SignInAlert = 'wrong' | 'tooMany' | 'network'

// The control that takes focus when the view mounts.
export type SignInFocus = 'email' | 'password' | 'forgot' | 'submit'

export type SignInViewProps = {
  email: string
  password: string
  onEmailChange: (value: string) => void
  onPasswordChange: (value: string) => void
  // Called by the button, and by Enter in either field. Enter is handled here so it works while the button is disabled.
  onSubmit: () => void
  emailError?: string
  passwordError?: string
  alert?: SignInAlert
  // The countdown shown under the fields, as "MM:SS". Shown only when set.
  retryIn?: string
  busy?: boolean
  submitDisabled?: boolean
  focus?: SignInFocus
}

const ALERT_ID = 'sign-in-alert'

// The presentational sign-in form. All state comes in through props; the live page and the stories supply it.
export function SignInView({
  email,
  password,
  onEmailChange,
  onPasswordChange,
  onSubmit,
  emailError,
  passwordError,
  alert,
  retryIn,
  busy,
  submitDisabled,
  focus,
}: SignInViewProps) {
  const wrong = alert === 'wrong'
  const enter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    onSubmit()
  }

  return (
    <AuthShell heading="Sign in">
      {wrong ? <AuthAlert id={ALERT_ID}>Email or password is not right</AuthAlert> : null}
      {alert === 'tooMany' ? <AuthAlert>Too many attempts. Try again in a few minutes.</AuthAlert> : null}
      {alert === 'network' ? <AuthAlert>Could not sign in. Check your connection and try again.</AuthAlert> : null}
      <AuthForm busy={busy} onSubmit={onSubmit}>
        <AuthField
          id="sign-in-email"
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          autoFocus={focus === 'email'}
          value={email}
          onChange={(event) => onEmailChange(event.target.value)}
          onKeyDown={enter}
          error={emailError}
          invalid={wrong}
          describedBy={wrong ? ALERT_ID : undefined}
        />
        <AuthField
          id="sign-in-password"
          label="Password"
          type="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          autoFocus={focus === 'password'}
          value={password}
          onChange={(event) => onPasswordChange(event.target.value)}
          onKeyDown={enter}
          error={passwordError}
          invalid={wrong}
          describedBy={wrong ? ALERT_ID : undefined}
        />
        <AuthSubmit
          disabled={Boolean(busy) || Boolean(submitDisabled)}
          busy={busy}
          busyLabel="Signing in…"
          autoFocus={focus === 'submit'}
        >
          Sign in
        </AuthSubmit>
        {retryIn ? <p className="text-[12px] text-parchment-muted-ink">{`Try again in ${retryIn}`}</p> : null}
        <AuthLink href="/forgot-password" autoFocus={focus === 'forgot'}>
          Forgot password?
        </AuthLink>
      </AuthForm>
    </AuthShell>
  )
}

const FOCUS: Partial<Record<SignInState, SignInFocus>> = {
  EmailFocused: 'email',
  PasswordFocused: 'password',
  ForgotPasswordLinkFocused: 'forgot',
  SignInButtonFocused: 'submit',
}

// The values the pen shows in each state's fields. A blank field shows its placeholder.
const PEN_FILLED = { email: 'reader@example.com', password: 'correct-horse-battery' }
const PEN_VALUES: Partial<Record<SignInState, { email: string; password: string }>> = {
  Ready: PEN_FILLED,
  PasswordFocused: PEN_FILLED,
  SignInButtonFocused: PEN_FILLED,
  WrongEmailOrPassword: PEN_FILLED,
  TooManyAttempts: PEN_FILLED,
  Submitting: PEN_FILLED,
  NetworkOrServiceError: PEN_FILLED,
  BadEmailFormat: { email: 'reader@example', password: PEN_FILLED.password },
  EmptyEmail: { email: '', password: PEN_FILLED.password },
  EmptyPassword: { email: PEN_FILLED.email, password: '' },
}

// The states the pen draws with the submit control in its count-wash fill. The others show it in the accent.
const PEN_SUBMIT_DISABLED = new Set<SignInState>([
  'Empty',
  'EmailFocused',
  'ForgotPasswordLinkFocused',
  'EmptyEmail',
  'EmptyPassword',
  'BothFieldsEmpty',
  'WrongEmailOrPassword',
  'TooManyAttempts',
  'NetworkOrServiceError',
])

// The pen's fixtures: one export per state in the stories. The fields keep typed text, as before.
export function SignInScreen({ state }: { state: SignInState }) {
  return <SignInFixture key={state} state={state} />
}

function SignInFixture({ state }: { state: SignInState }) {
  const start = PEN_VALUES[state] ?? { email: '', password: '' }
  const [email, setEmail] = useState(start.email)
  const [password, setPassword] = useState(start.password)
  return (
    <SignInView
      email={email}
      password={password}
      onEmailChange={setEmail}
      onPasswordChange={setPassword}
      onSubmit={() => {}}
      emailError={
        state === 'EmptyEmail' || state === 'BothFieldsEmpty'
          ? 'Enter your email address.'
          : state === 'BadEmailFormat'
            ? 'Enter an email address in the right format.'
            : undefined
      }
      passwordError={state === 'EmptyPassword' || state === 'BothFieldsEmpty' ? 'Enter your password.' : undefined}
      alert={
        state === 'WrongEmailOrPassword'
          ? 'wrong'
          : state === 'TooManyAttempts'
            ? 'tooMany'
            : state === 'NetworkOrServiceError'
              ? 'network'
              : undefined
      }
      retryIn={state === 'TooManyAttempts' ? '02:14' : undefined}
      busy={state === 'Submitting'}
      submitDisabled={PEN_SUBMIT_DISABLED.has(state)}
      focus={FOCUS[state]}
    />
  )
}
