import { useState } from 'react'
import { Check, Circle } from 'lucide-react'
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
const LENGTH_ID = 'new-password-length'
const GUIDANCE_ID = 'new-password-guidance'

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
  meterScore?: StrengthScore
  lengthHint: string
  lengthMet: boolean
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
  meterScore,
  lengthHint,
  lengthMet,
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
        <div className="flex flex-col gap-2">
          <AuthField
            id="new-password"
            label="New password"
            type="password"
            autoComplete="new-password"
            placeholder="Enter a new password"
            describedBy={[LENGTH_ID, guidance === 'paragraph' ? GUIDANCE_ID : undefined].filter(Boolean).join(' ')}
            invalid={passwordInvalid}
            error={guidance === 'error' ? GUIDANCE : undefined}
            value={password}
            onChange={onPasswordChange ? (event) => onPasswordChange(event.target.value) : undefined}
          />
          <div className="flex flex-col gap-1.5">
            <p
              id={LENGTH_ID}
              className={`flex items-center gap-1.5 text-[12px] ${lengthMet ? 'text-parchment-positive-ink' : 'text-parchment-muted-ink'}`}
            >
              {lengthMet ? <Check aria-hidden="true" className="size-[13px]" /> : <Circle aria-hidden="true" className="size-[13px]" />}
              <span>{lengthHint}</span>
            </p>
            {meterScore !== undefined ? <PasswordStrengthMeter score={meterScore} /> : null}
            {guidance === 'paragraph' ? (
              <p id={GUIDANCE_ID} className="text-[12px] text-parchment-destructive-ink">
                {GUIDANCE}
              </p>
            ) : null}
          </div>
        </div>
        <AuthField
          id="confirm-password"
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          placeholder="Re-enter your new password"
          error={confirmError}
          value={confirmation}
          onChange={onConfirmationChange ? (event) => onConfirmationChange(event.target.value) : undefined}
        />
        <AuthSubmit disabled={submitDisabled ?? busy} busy={busy} busyLabel="Setting password…">
          Set password
        </AuthSubmit>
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
    state === 'PasswordUnder10Characters' || state === 'TooWeak' || state === 'Weak' || state === 'Fair' ? 'paragraph' : 'none'

  return (
    <SetNewPasswordForm
      busy={state === 'Submitting'}
      networkError={state === 'NetworkOrServiceError'}
      meterScore={meterScore}
      lengthHint={lengthHint}
      lengthMet={state !== 'Empty' && state !== 'PasswordUnder10Characters'}
      passwordInvalid={state === 'PasswordUnder10Characters'}
      guidance={guidance}
      confirmError={state === 'ConfirmPasswordDoesNotMatch' ? 'Passwords do not match.' : undefined}
      // The pen enables Set password only once the password is strong enough, or while a request is in flight.
      submitDisabled={!(state === 'Strong' || state === 'VeryStrong' || state === 'NetworkOrServiceError')}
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
  // Weak guidance is a paragraph under the meter, as the pen draws it, whether or not the length rule is met. Only the
  // server's refusal is shown as the field's own error.
  const guidance = refusedAsWeak ? 'error' : password !== '' && weak ? 'paragraph' : 'none'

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
      meterScore={score}
      lengthHint={password === '' ? LENGTH_HINT : `${LENGTH_HINT} · ${lengthMet ? 'met' : 'not met'}`}
      lengthMet={password !== '' && lengthMet}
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
