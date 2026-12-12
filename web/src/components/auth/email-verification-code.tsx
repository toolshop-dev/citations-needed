import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AuthAlert, AuthForm, AuthShell, AuthSubmit } from './auth-shell'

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
const LABEL_ID = 'verification-code-label'
const ERROR_ID = 'verification-code-error'
const DIGITS = [1, 2, 3, 4, 5, 6]

// Six single-digit boxes in one labelled group. Each box is named by its digit, and all of them
// describe the error message when the code is wrong or expired.
function CodeBoxes({ error, autoFocus, filled }: { error?: string; autoFocus: boolean; filled: boolean }) {
  return (
    <div role="group" aria-labelledby={LABEL_ID} className="flex flex-col gap-1.5">
      <span id={LABEL_ID} className="text-[13px] font-medium text-parchment-ink">
        Verification code
      </span>
      <div className="flex gap-2">
        {DIGITS.map((digit) => (
          <Input
            key={digit}
            inputMode="numeric"
            maxLength={1}
            aria-label={`Verification code digit ${digit} of 6`}
            autoComplete={digit === 1 ? 'one-time-code' : undefined}
            autoFocus={autoFocus && digit === 1}
            defaultValue={filled ? String(digit) : undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? ERROR_ID : undefined}
            className="h-[46px] min-w-0 flex-1 border-parchment-rule bg-parchment-sheet px-0 text-center text-[15px] text-parchment-ink focus-visible:ring-2 focus-visible:ring-ring/50"
          />
        ))}
      </div>
      {error ? (
        <p id={ERROR_ID} className="text-[13px] text-parchment-destructive-ink">
          {error}
        </p>
      ) : null}
    </div>
  )
}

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
        <CodeBoxes error={error} autoFocus={state === 'CodeFocused'} filled={state === 'Ready'} />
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
