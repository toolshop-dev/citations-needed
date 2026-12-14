import { useState } from 'react'
import { ApiError, confirmPasswordReset } from '@/lib/api'
import {
  canSubmitPassword,
  MIN_PASSWORD_LENGTH,
  MIN_SCORE,
  passwordLength,
  strengthLevel,
  type StrengthScore,
} from '@/lib/password-strength'
import { AuthAlert, AuthField, AuthForm, AuthLink, AuthShell, AuthSubmit } from './auth-shell'
import { PasswordStrengthMeter } from './password-strength-meter'

export type SetNewPasswordState =
  | 'Empty'
  | 'PasswordUnder10Characters'
  | 'TooWeak'
  | 'Weak'
  | 'Fair'
  | 'Strong'
  | 'VeryStrong'
  | 'ConfirmPasswordDoesNotMatch'
  | 'Submitting'
  | 'NetworkOrServiceError'
  | 'ExpiredOrUsedLink'
  | 'PasswordAccepted'

const GUIDANCE = 'Choose a stronger password. Avoid common words and patterns.'
const NOT_SET = 'Could not set the password. Check your connection and try again.'
const EXPIRED = 'This link has expired. Request a new one.'
const LENGTH_HINT = `At least ${MIN_PASSWORD_LENGTH} characters`

// The meter's score for each pen state. Empty has no meter.
const METER: Partial<Record<SetNewPasswordState, StrengthScore>> = {
  PasswordUnder10Characters: 0,
  TooWeak: 0,
  Weak: 1,
  Fair: 2,
  Strong: 3,
  VeryStrong: 4,
  ConfirmPasswordDoesNotMatch: 3,
  Submitting: 3,
  NetworkOrServiceError: 3,
}

type FormProps = {
  busy?: boolean
  networkError?: boolean
  submitLabel?: string
  meterScore?: StrengthScore
  lengthHint: string
  passwordInvalid?: boolean
  // The guidance under the field, shown as the field's error (guidanceAsError) or as a paragraph below the meter.
  guidance?: 'none' | 'error' | 'paragraph'
  confirmError?: string
  password?: string
  confirmation?: string
  onPasswordChange?: (value: string) => void
  onConfirmationChange?: (value: string) => void
  onSubmit?: () => void
  submitDisabled?: boolean
}

// The form as the pen draws it. The state-driven screen and the live page both render this.
function SetNewPasswordForm({
  busy,
  networkError,
  submitLabel = 'Set password',
  meterScore,
  lengthHint,
  passwordInvalid,
  guidance = 'none',
  confirmError,
  password,
  confirmation,
  onPasswordChange,
  onConfirmationChange,
  onSubmit,
  submitDisabled,
}: FormProps) {
  return (
    <AuthShell heading="Set a new password">
      {networkError ? <AuthAlert>{NOT_SET}</AuthAlert> : null}
      <AuthForm busy={busy} onSubmit={onSubmit ? () => onSubmit() : undefined}>
        <AuthField
          id="new-password"
          label="New password"
          type="password"
          autoComplete="new-password"
          hint={lengthHint}
          invalid={passwordInvalid}
          error={guidance === 'error' ? GUIDANCE : undefined}
          value={password}
          onChange={onPasswordChange ? (event) => onPasswordChange(event.target.value) : undefined}
        />
        {meterScore !== undefined ? <PasswordStrengthMeter score={meterScore} /> : null}
        {guidance === 'paragraph' ? <p className="text-[12px] text-parchment-muted-ink">{GUIDANCE}</p> : null}
        <AuthField
          id="confirm-password"
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          error={confirmError}
          value={confirmation}
          onChange={onConfirmationChange ? (event) => onConfirmationChange(event.target.value) : undefined}
        />
        <AuthSubmit disabled={submitDisabled ?? busy}>{submitLabel}</AuthSubmit>
      </AuthForm>
    </AuthShell>
  )
}

function ExpiredOrUsedLinkView() {
  return (
    <AuthShell heading="Set a new password">
      <AuthAlert>{EXPIRED}</AuthAlert>
      <AuthLink href="/forgot-password">Forgot password</AuthLink>
    </AuthShell>
  )
}

function PasswordAcceptedView() {
  return (
    <AuthShell heading="Password set">
      <p className="text-[14px] text-parchment-ink">Password set. Sign in.</p>
      <AuthLink href="/login">Sign in</AuthLink>
    </AuthShell>
  )
}

export function SetNewPasswordScreen({ state }: { state: SetNewPasswordState }) {
  if (state === 'ExpiredOrUsedLink') return <ExpiredOrUsedLinkView />
  if (state === 'PasswordAccepted') return <PasswordAcceptedView />

  const meterScore = METER[state]
  const lengthHint =
    state === 'Empty' ? LENGTH_HINT : state === 'PasswordUnder10Characters' ? `${LENGTH_HINT} · not met` : `${LENGTH_HINT} · met`
  const guidance =
    state === 'TooWeak' ? 'error' : state === 'PasswordUnder10Characters' || state === 'Weak' || state === 'Fair' ? 'paragraph' : 'none'

  return (
    <SetNewPasswordForm
      busy={state === 'Submitting'}
      networkError={state === 'NetworkOrServiceError'}
      meterScore={meterScore}
      lengthHint={lengthHint}
      passwordInvalid={state === 'PasswordUnder10Characters'}
      guidance={guidance}
      confirmError={state === 'ConfirmPasswordDoesNotMatch' ? 'Passwords do not match.' : undefined}
    />
  )
}

// The live page at /set-password?token=. The token comes from the reset link. The submit is enabled only when the
// password is 10 characters or more, scores 3 or 4, and the confirmation repeats it.
export function SetNewPasswordPage({ token }: { token: string | null }) {
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [phase, setPhase] = useState<'editing' | 'submitting' | 'networkError' | 'expired' | 'accepted'>('editing')
  const [refusedAsWeak, setRefusedAsWeak] = useState(false)

  if (!token || phase === 'expired') return <ExpiredOrUsedLinkView />
  if (phase === 'accepted') return <PasswordAcceptedView />

  const score = password === '' ? undefined : strengthLevel(password).score
  const lengthMet = passwordLength(password) >= MIN_PASSWORD_LENGTH
  const weak = score !== undefined && score < MIN_SCORE
  const guidance = refusedAsWeak || (lengthMet && weak) ? 'error' : password !== '' && !lengthMet && weak ? 'paragraph' : 'none'

  async function submit() {
    if (!token || phase === 'submitting' || !canSubmitPassword(password, confirmation)) return
    setPhase('submitting')
    setRefusedAsWeak(false)
    try {
      await confirmPasswordReset(token, password)
    } catch (error) {
      if (error instanceof ApiError && error.serverMessage === 'expired_or_used_link') setPhase('expired')
      else if (error instanceof ApiError && error.serverMessage === 'weak_password') {
        setRefusedAsWeak(true)
        setPhase('editing')
      } else setPhase('networkError')
      return
    }
    setPhase('accepted')
  }

  const busy = phase === 'submitting'
  return (
    <SetNewPasswordForm
      busy={busy}
      networkError={phase === 'networkError'}
      submitLabel={busy ? 'Setting password…' : 'Set password'}
      meterScore={score}
      lengthHint={password === '' ? LENGTH_HINT : `${LENGTH_HINT} · ${lengthMet ? 'met' : 'not met'}`}
      passwordInvalid={password !== '' && !lengthMet}
      guidance={guidance}
      confirmError={confirmation !== '' && confirmation !== password ? 'Passwords do not match.' : undefined}
      password={password}
      confirmation={confirmation}
      onPasswordChange={(value) => {
        setPassword(value)
        setRefusedAsWeak(false)
      }}
      onConfirmationChange={setConfirmation}
      onSubmit={submit}
      submitDisabled={busy || !canSubmitPassword(password, confirmation)}
    />
  )
}
