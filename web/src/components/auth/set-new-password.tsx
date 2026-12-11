import { AuthAlert, AuthField, AuthForm, AuthLink, AuthShell, AuthSubmit } from './auth-shell'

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

// The strength level for each state, from 0 (none) to 4 (very strong). Empty has no meter.
const LEVEL: Partial<Record<SetNewPasswordState, { text: string; level: number }>> = {
  PasswordUnder10Characters: { text: 'Too weak', level: 1 },
  TooWeak: { text: 'Too weak', level: 1 },
  Weak: { text: 'Weak', level: 2 },
  Fair: { text: 'Fair', level: 3 },
  Strong: { text: 'Strong', level: 4 },
  VeryStrong: { text: 'Very strong', level: 4 },
  ConfirmPasswordDoesNotMatch: { text: 'Strong', level: 4 },
  Submitting: { text: 'Strong', level: 4 },
  NetworkOrServiceError: { text: 'Strong', level: 4 },
}

function StrengthMeter({ text, level }: { text: string; level: number }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-[12px]">
        <span className="text-parchment-muted-ink">Password strength</span>
        <span className="font-semibold text-parchment-ink">{text}</span>
      </div>
      <div className="flex gap-1">
        {[1, 2, 3, 4].map((segment) => (
          <span
            key={segment}
            className={`h-1 flex-1 rounded-full ${segment <= level ? 'bg-parchment-accent' : 'bg-parchment-rule'}`}
          />
        ))}
      </div>
    </div>
  )
}

export function SetNewPasswordScreen({ state }: { state: SetNewPasswordState }) {
  if (state === 'ExpiredOrUsedLink') {
    return (
      <AuthShell heading="Set a new password">
        <AuthAlert>This link has expired. Request a new one.</AuthAlert>
        <AuthLink>Forgot password</AuthLink>
      </AuthShell>
    )
  }
  if (state === 'PasswordAccepted') {
    return (
      <AuthShell heading="Password set">
        <p className="text-[14px] text-parchment-ink">Password set. Sign in.</p>
        <AuthLink>Sign in</AuthLink>
      </AuthShell>
    )
  }

  const length = state === 'Empty' ? 'At least 10 characters' : state === 'PasswordUnder10Characters'
    ? 'At least 10 characters · not met'
    : 'At least 10 characters · met'
  const meter = LEVEL[state]
  const showGuidance = state === 'PasswordUnder10Characters' || state === 'TooWeak' || state === 'Weak' || state === 'Fair'
  const mismatch = state === 'ConfirmPasswordDoesNotMatch'
  const passwordInvalid = state === 'PasswordUnder10Characters'

  return (
    <AuthShell heading="Set a new password">
      {state === 'NetworkOrServiceError' ? (
        <AuthAlert>Could not set the password. Check your connection and try again.</AuthAlert>
      ) : null}
      <AuthForm busy={state === 'Submitting'}>
        <AuthField
          id="new-password"
          label="New password"
          type="password"
          autoComplete="new-password"
          hint={length}
          invalid={passwordInvalid}
          error={state === 'TooWeak' ? GUIDANCE : undefined}
        />
        {meter ? <StrengthMeter text={meter.text} level={meter.level} /> : null}
        {showGuidance && state !== 'TooWeak' ? <p className="text-[12px] text-parchment-muted-ink">{GUIDANCE}</p> : null}
        <AuthField
          id="confirm-password"
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          error={mismatch ? 'Passwords do not match.' : undefined}
        />
        <AuthSubmit disabled={state === 'Submitting'}>Set password</AuthSubmit>
      </AuthForm>
    </AuthShell>
  )
}
