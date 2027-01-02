import { useId, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import { LoaderCircle } from 'lucide-react'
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
  // Not in the pen yet (#74): a failed resend, with an alert and a retry control. The pen change is a separate task.
  | 'ResendFailed'

// The props the container adds. All are optional, so a story that passes only `state` renders as the pen draws it.
export type EmailVerificationCodeProps = {
  state: EmailVerificationCodeState
  // The six digits. Without them the screen holds its own values, as the pen states do.
  values?: string[]
  onValuesChange?: (next: string[]) => void
  onSubmit?: () => void
  onResend?: () => void
  // Seconds until a new code can be requested. Without it the pen's fixed 00:24 is shown.
  resendSeconds?: number
}

// mm:ss for the resend countdown.
function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

const INTRO = 'Enter the six-digit code we sent to your email address.'
const NETWORK_ERROR = 'Could not verify the code. Check your connection and try again.'
const COUNTDOWN_ID = 'resend-countdown'
const DIGITS = [1, 2, 3, 4, 5, 6]
// The digits the pen shows in the filled code states (Ready, WrongCode, NetworkOrServiceError).
const PEN_CODE = ['4', '8', '3', '2', '0', '6']
const FILLED = ['Ready', 'WrongCode', 'NetworkOrServiceError']
const EMPTY = ['', '', '', '', '', '']

// Six single-digit boxes in one labelled group. A paste fills all six in order, typing a digit moves on to
// the next box, Backspace on an empty box moves back, and non-digits are dropped. Each box is named by its
// digit, and all of them describe the error when the code is wrong or expired. The values live in the
// screen, so the Verify button can follow them.
function CodeBoxes({
  error,
  errorIsAlert,
  autoFocus,
  values,
  setValues,
  tone,
}: {
  error?: string
  // A failure the user must act on (a network error) is announced as an alert; a wrong code is read with its boxes.
  errorIsAlert?: boolean
  autoFocus: boolean
  values: string[]
  setValues: (next: string[]) => void
  tone: 'default' | 'focused' | 'destructive' | 'busy'
}) {
  const id = useId()
  const labelId = `${id}-label`
  const errorId = `${id}-error`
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

  // A filled box keeps its digit until Backspace clears it: maxLength 1 stops a second character from
  // being typed, and Backspace removes the digit first, so focus moves back only from an empty box.
  // More than one digit in a change event comes from autofill, so it fills from this box onward.
  const onChange = (index: number, raw: string) => {
    const digits = raw.replace(/\D/g, '')
    if (digits.length > 1) return fill(index, digits)
    const next = [...values]
    next[index] = digits
    setValues(next)
    if (digits && index < 5) refs.current[index + 1]?.focus()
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
  // The shared Input draws a pink ring on aria-invalid. The pen's error state is the red border alone, so that ring is
  // switched off here. The focus ring stays on for a box that is both invalid and focused.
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
              className={`h-[46px] min-w-0 flex-1 rounded-[5px] px-0 text-center text-[19px] font-semibold text-parchment-ink focus-visible:ring-2 focus-visible:ring-ring/50 aria-invalid:ring-0 focus-visible:aria-invalid:ring-2 focus-visible:aria-invalid:ring-ring/50 md:text-[19px] ${boxFill} ${focusedBox ? 'border-parchment-accent' : boxBorder}`}
            />
          )
        })}
      </div>
      {error ? (
        <p id={errorId} role={errorIsAlert ? 'alert' : undefined} className="text-[13px] text-parchment-destructive-ink">
          {error}
        </p>
      ) : null}
    </div>
  )
}

export function EmailVerificationCodeScreen({ state, values: valuesProp, onValuesChange, onSubmit, onResend, resendSeconds }: EmailVerificationCodeProps) {
  const [ownValues, setOwnValues] = useState<string[]>(() => (FILLED.includes(state) ? PEN_CODE : EMPTY))
  const values = valuesProp ?? ownValues
  const setValues = onValuesChange ?? setOwnValues
  const codeComplete = values.every((v) => v !== '')
  const waiting = (resendSeconds ?? 0) > 0
  const error =
    state === 'WrongCode'
      ? 'That code is not right. Check the email and try again.'
      : state === 'ExpiredCode'
        ? 'This code has expired. Resend it.'
        : undefined
  // The live flow passes the countdown, which ends on its own: once it reaches zero the control is enabled again even
  // though the state stays ResendSent. The fixtures pass no countdown, so their state decides.
  const resendTooSoon = waiting || (resendSeconds === undefined && (state === 'ResendTooSoon' || state === 'ResendSent'))
  const tone =
    state === 'CodeFocused'
      ? 'focused'
      : state === 'NetworkOrServiceError' || state === 'WrongCode' || state === 'ExpiredCode'
        ? 'destructive'
        : state === 'Submitting' || state === 'Resending'
          ? 'busy'
          : 'default'
  // A network failure shows under the six boxes, as the pen draws it, rather than as a message above the form.
  const boxError = error ?? (state === 'NetworkOrServiceError' ? NETWORK_ERROR : undefined)
  return (
    <AuthShell heading="Email verification code" intro={INTRO}>
      {state === 'ResendSent' ? <AuthAlert tone="info">A new code has been sent.</AuthAlert> : null}
      {state === 'ResendFailed' ? <AuthAlert>We could not send a new code. Try again.</AuthAlert> : null}
      <AuthForm busy={state === 'Submitting'} onSubmit={onSubmit ? () => onSubmit() : undefined}>
        <CodeBoxes
          error={boxError}
          errorIsAlert={state === 'NetworkOrServiceError'}
          autoFocus={state === 'CodeFocused'}
          values={values}
          setValues={setValues}
          tone={tone}
        />
        <AuthSubmit
          disabled={state === 'Submitting' || state === 'Resending' || !codeComplete}
          busy={state === 'Submitting'}
          busyLabel="Verifying…"
        >
          Verify
        </AuthSubmit>
        {state === 'Resending' ? (
          <p className="flex items-center gap-1.5 text-[13px] text-parchment-accent">
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            Resending…
          </p>
        ) : (
          <>
            <Button
              variant="ghost"
              className="self-start text-parchment-accent focus-visible:ring-2 focus-visible:ring-ring/50 disabled:text-parchment-muted-ink disabled:opacity-100"
              type="button"
              onClick={onResend}
              disabled={resendTooSoon}
              aria-describedby={resendTooSoon ? COUNTDOWN_ID : undefined}
            >
              Resend code
            </Button>
            {resendTooSoon ? (
              <p id={COUNTDOWN_ID} className="text-[12px] text-parchment-muted-ink">
                Resend available in {resendSeconds === undefined ? '00:24' : formatCountdown(resendSeconds)}
              </p>
            ) : null}
          </>
        )}
      </AuthForm>
    </AuthShell>
  )
}
