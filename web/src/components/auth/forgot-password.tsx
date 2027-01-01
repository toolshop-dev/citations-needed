import { useState, type KeyboardEvent } from 'react'
import { ApiError, requestPasswordReset } from '@/lib/api'
import { navigatePath } from '@/lib/router'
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
const TOO_MANY = 'Too many requests. Try again in a few minutes.'
const NOT_SENT = 'Could not send the reset link. Check your connection and try again.'
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// The email each pen state shows. The blank states show the placeholder.
const PEN_EMAIL: Record<ForgotPasswordState, string> = {
  Empty: '',
  EmptyEmail: '',
  Ready: 'reader@example.com',
  BadEmailFormat: 'reader@example',
  TooManyRequests: 'reader@example.com',
  Submitting: 'reader@example.com',
  NetworkOrServiceError: 'reader@example.com',
}

type Props = {
  alert?: 'tooManyRequests' | 'networkOrServiceError'
  busy?: boolean
  emailError?: string
  email: string
  onEmailChange: (value: string) => void
  onSubmit: () => void
}

// The form as the pen draws it. The state-driven screen and the live page both render this. The button is disabled
// while the field is empty, while a request is in flight, and after a rate limit.
function ForgotPasswordView({ alert, busy, emailError, email, onEmailChange, onSubmit }: Props) {
  // A disabled default button stops implicit submission, so Enter in the field is handled here, as sign in does.
  const enter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    // Enter must not send what the button cannot: no second request while one is in flight, and none after a rate limit.
    if (busy || alert === 'tooManyRequests') return
    onSubmit()
  }
  const disabled = Boolean(busy) || email.trim() === '' || alert === 'tooManyRequests'
  return (
    <AuthShell heading="Forgot password" intro={INTRO}>
      {alert === 'tooManyRequests' ? <AuthAlert>{TOO_MANY}</AuthAlert> : null}
      {alert === 'networkOrServiceError' ? <AuthAlert>{NOT_SENT}</AuthAlert> : null}
      <AuthForm busy={busy} onSubmit={() => onSubmit()}>
        <AuthField
          id="forgot-email"
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => onEmailChange(event.target.value)}
          onKeyDown={enter}
          error={emailError}
        />
        <AuthSubmit disabled={disabled} busy={busy} busyLabel="Sending…">
          Send reset link
        </AuthSubmit>
        <AuthLink href="/login">Back to sign in</AuthLink>
      </AuthForm>
    </AuthShell>
  )
}

export function ForgotPasswordScreen({ state }: { state: ForgotPasswordState }) {
  return <ForgotPasswordFixture key={state} state={state} />
}

function ForgotPasswordFixture({ state }: { state: ForgotPasswordState }) {
  const [email, setEmail] = useState(PEN_EMAIL[state])
  const emailError =
    state === 'EmptyEmail'
      ? 'Enter your email address.'
      : state === 'BadEmailFormat'
        ? 'Enter an email address in the right format.'
        : undefined
  return (
    <ForgotPasswordView
      alert={state === 'TooManyRequests' ? 'tooManyRequests' : state === 'NetworkOrServiceError' ? 'networkOrServiceError' : undefined}
      busy={state === 'Submitting'}
      emailError={emailError}
      email={email}
      onEmailChange={setEmail}
      onSubmit={() => {}}
    />
  )
}

// The live page at /forgot-password. A well-formed email goes to the server, and a sent request goes to Check your email.
// The server answers the same for an account that exists and one that does not, so the page does not say which.
export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [problem, setProblem] = useState<'emailEmpty' | 'emailFormat' | undefined>()
  const [alert, setAlert] = useState<'tooManyRequests' | 'networkOrServiceError' | undefined>()
  const [busy, setBusy] = useState(false)

  async function send() {
    if (busy) return
    const address = email.trim()
    if (address === '') {
      setProblem('emailEmpty')
      return
    }
    if (!EMAIL_PATTERN.test(address)) {
      setProblem('emailFormat')
      return
    }
    setProblem(undefined)
    setAlert(undefined)
    setBusy(true)
    try {
      await requestPasswordReset(address)
    } catch (error) {
      setBusy(false)
      setAlert(error instanceof ApiError && error.status === 429 ? 'tooManyRequests' : 'networkOrServiceError')
      return
    }
    navigatePath('/check-your-email')
  }

  return (
    <ForgotPasswordView
      alert={alert}
      busy={busy}
      emailError={problem === 'emailEmpty' ? 'Enter your email address.' : problem === 'emailFormat' ? 'Enter an email address in the right format.' : undefined}
      email={email}
      // Editing the address clears a rate-limit message, so the button can be tried again. The server still decides.
      onEmailChange={(value) => {
        setEmail(value)
        if (alert === 'tooManyRequests') setAlert(undefined)
      }}
      onSubmit={send}
    />
  )
}
