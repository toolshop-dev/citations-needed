import { useId, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react'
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
const DIGITS = [1, 2, 3, 4, 5, 6]
// The pen draws Verify pale (disabled) in these states and accent (enabled) in Ready, WrongCode and
// NetworkOrServiceError. Submitting is disabled while the request is in flight, as before.
const VERIFY_DISABLED: EmailVerificationCodeState[] = [
  'Empty',
  'CodeFocused',
  'ExpiredCode',
  'ResendTooSoon',
  'ResendSent',
  'Resending',
  'Submitting',
]
const EMPTY = ['', '', '', '', '', '']

// Six single-digit boxes in one labelled group. A paste fills all six in order, typing a digit moves on to
// the next box, Backspace on an empty box moves back, and non-digits are dropped. Each box is named by its
// digit, and all of them describe the error when the code is wrong or expired.
function CodeBoxes({
  error,
  autoFocus,
  filled,
  tone,
}: {
  error?: string
  autoFocus: boolean
  filled: boolean
  tone: 'default' | 'focused' | 'destructive' | 'busy'
}) {
  const id = useId()
  const labelId = `${id}-label`
  const errorId = `${id}-error`
  const [values, setValues] = useState<string[]>(() => (filled ? ['1', '2', '3', '4', '5', '6'] : EMPTY))
  const refs = useRef<(HTMLInputElement | null)[]>([])

  // Writes digits into the boxes from `start` onward, then moves focus to the next empty box.
  const fill = (start: number, digits: string) => {
    const next = [...values]
    let index = start
    for (const d of digits) {
      if (index > 5) break
      next[index] = d
      index += 1
    }
    setValues(next)
    refs.current[Math.min(index, 5)]?.focus()
  }

  const onChange = (index: number, raw: string) => {
    const digits = raw.replace(/\D/g, '')
    if (digits.length === 0) {
      const next = [...values]
      next[index] = ''
      setValues(next)
      return
    }
    // A typed digit into a filled box arrives as two characters; keep the new one.
    const added = values[index] && digits.length > 1 ? digits.replace(values[index], '') : digits
    if (added.length > 1) return fill(index, added)
    const next = [...values]
    next[index] = added.slice(-1)
    setValues(next)
    if (index < 5) refs.current[index + 1]?.focus()
  }

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const digits = event.clipboardData.getData('text').replace(/\D/g, '')
    if (digits.length === 0) return
    event.preventDefault()
    fill(0, digits)
  }

  const onKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Backspace' && values[index] === '' && index > 0) refs.current[index - 1]?.focus()
  }

  const boxBorder = tone === 'destructive' ? 'border-parchment-destructive-ink' : 'border-parchment-rule'
  const boxFill = tone === 'busy' ? 'bg-parchment-secondary-paper' : 'bg-parchment-sheet'
  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-[5px]">
      <span id={labelId} className="text-[13px] font-medium text-parchment-ink">
        Verification code
      </span>
      <div className="flex gap-2">
        {DIGITS.map((digit) => {
          const index = digit - 1
          const focusedBox = tone === 'focused' && index === 0
          return (
            <Input
              key={digit}
              ref={(el) => {
                refs.current[index] = el
              }}
              inputMode="numeric"
              maxLength={1}
              value={values[index]}
              onChange={(event) => onChange(index, event.target.value)}
              onPaste={onPaste}
              onKeyDown={(event) => onKeyDown(index, event)}
              aria-label={`Verification code digit ${digit} of 6`}
              autoComplete={digit === 1 ? 'one-time-code' : undefined}
              autoFocus={autoFocus && digit === 1}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              className={`h-[46px] min-w-0 flex-1 px-0 text-center text-[15px] text-parchment-ink focus-visible:ring-2 focus-visible:ring-ring/50 ${boxFill} ${focusedBox ? 'border-parchment-accent' : boxBorder}`}
            />
          )
        })}
      </div>
      {error ? (
        <p id={errorId} className="text-[13px] text-parchment-destructive-ink">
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
  const tone =
    state === 'CodeFocused'
      ? 'focused'
      : state === 'NetworkOrServiceError' || state === 'WrongCode' || state === 'ExpiredCode'
        ? 'destructive'
        : state === 'Submitting' || state === 'Resending'
          ? 'busy'
          : 'default'
  return (
    <AuthShell heading="Email verification code" intro={INTRO}>
      {state === 'NetworkOrServiceError' ? (
        <AuthAlert>Could not verify the code. Check your connection and try again.</AuthAlert>
      ) : null}
      {state === 'ResendSent' ? <AuthAlert tone="info">A new code has been sent.</AuthAlert> : null}
      <AuthForm busy={state === 'Submitting'}>
        <CodeBoxes error={error} autoFocus={state === 'CodeFocused'} filled={state === 'Ready'} tone={tone} />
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
        <AuthSubmit disabled={VERIFY_DISABLED.includes(state)}>Verify</AuthSubmit>
      </AuthForm>
    </AuthShell>
  )
}
