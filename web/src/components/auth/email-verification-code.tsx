import { Button } from '@/components/ui/button'
import { AuthAlert, AuthField, AuthForm, AuthShell, AuthSubmit } from './auth-shell'

export type EmailVerificationCodeState =
  | 'Empty'
  | 'CodeFocused'
  | 'Ready'
  | 'WrongCode'
  | 'ExpiredCode'
  | 'ResendTooSoon'
  | 'ResendSent'
  | 'Submitting'
  | 'Resending'
  | 'NetworkOrServiceError'

const INTRO = 'Enter the six-digit code we sent to your email address.'
const COUNTDOWN_ID = 'resend-countdown'

export function EmailVerificationCodeScreen({ state }: { state: EmailVerificationCodeState }) {
  const error =
    state === 'WrongCode'
      ? 'That code is not right. Check the email and try again.'
      : state === 'ExpiredCode'
        ? 'This code has expired. Resend it.'
        : undefined
  const resendTooSoon = state === 'ResendTooSoon' || state === 'ResendSent'
  return (
    <AuthShell heading="Email verification code" intro={INTRO}>
      {state === 'NetworkOrServiceError' ? (
        <AuthAlert>Could not verify the code. Check your connection and try again.</AuthAlert>
      ) : null}
      {state === 'ResendSent' ? <AuthAlert tone="info">A new code has been sent.</AuthAlert> : null}
      <AuthForm busy={state === 'Submitting'}>
        <AuthField
          id="verification-code"
          label="Verification code"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus={state === 'CodeFocused'}
          defaultValue={state === 'Ready' ? '123456' : undefined}
          error={error}
        />
        {state === 'Resending' ? (
          <p className="text-[13px] text-parchment-muted-ink">Resending…</p>
        ) : (
          <>
            {resendTooSoon ? (
              <p id={COUNTDOWN_ID} className="text-[12px] text-parchment-muted-ink">
                Resend available in 00:24
              </p>
            ) : null}
            <Button
              variant="ghost"
              className="self-start focus-visible:ring-2 focus-visible:ring-ring/50"
              disabled={state === 'ResendTooSoon'}
              aria-describedby={resendTooSoon ? COUNTDOWN_ID : undefined}
            >
              Resend code
            </Button>
          </>
        )}
        <AuthSubmit disabled={state === 'Submitting'}>Verify</AuthSubmit>
      </AuthForm>
    </AuthShell>
  )
}
