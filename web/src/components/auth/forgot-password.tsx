import { useState } from 'react'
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

type Props = {
  alert?: 'tooManyRequests' | 'networkOrServiceError'
  busy?: boolean
  emailError?: string
  defaultEmail?: string
  email?: string
  onEmailChange?: (value: string) => void
  onSubmit?: () => void
}

// The form as the pen draws it. The state-driven screen and the live page both render this.
function ForgotPasswordView({ alert, busy, emailError, defaultEmail, email, onEmailChange, onSubmit }: Props) {
  return (
    <AuthShell heading="Forgot password" intro={INTRO}>
      {alert === 'tooManyRequests' ? <AuthAlert>{TOO_MANY}</AuthAlert> : null}
      {alert === 'networkOrServiceError' ? <AuthAlert>{NOT_SENT}</AuthAlert> : null}
      <AuthForm busy={busy} onSubmit={onSubmit ? () => onSubmit() : undefined}>
        <AuthField
          id="forgot-email"
          label="Email"
          type="email"
          autoComplete="email"
          defaultValue={email === undefined ? defaultEmail : undefined}
          value={email}
          onChange={onEmailChange ? (event) => onEmailChange(event.target.value) : undefined}
          error={emailError}
        />
        <AuthSubmit disabled={busy}>Send reset link</AuthSubmit>
        <AuthLink href="/login">Back to sign in</AuthLink>
      </AuthForm>
    </AuthShell>
  )
}

export function ForgotPasswordScreen({ state }: { state: ForgotPasswordState }) {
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
      defaultEmail={state === 'Ready' ? 'name@example.com' : undefined}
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
      onEmailChange={setEmail}
      onSubmit={send}
    />
  )
}
