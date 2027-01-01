import { createContext, useContext, useEffect, useRef, type FormEvent, type ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { BrandLockup } from '@/components/design/logo'
import { cn } from '@/lib/utils'

// True inside a form while a request is in flight. The fields read it to take the busy fill the pen draws.
const AuthBusy = createContext(false)

// The shared frame of every authentication screen, as the pen sets it: the compact lockup, the heading with a
// rule under it (and the intro above the rule), then the actions and messages. The column is centred vertically.
export function AuthShell({ heading, intro, children }: { heading: string; intro?: string; children?: ReactNode }) {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-parchment-paper px-[18px] py-12 text-parchment-ink">
      <div className="flex w-full max-w-[354px] flex-col gap-[21px]">
        <BrandLockup variant="compact" />
        <header className="flex flex-col gap-[5px] border-b border-parchment-rule pb-3">
          <h1 className="font-heading text-[36px] font-normal leading-[1.08] md:text-[42px]">{heading}</h1>
          {intro ? <p className="text-[14px] leading-[1.46] text-parchment-muted-ink">{intro}</p> : null}
        </header>
        <div className="flex flex-col gap-[14px]">{children}</div>
      </div>
    </main>
  )
}

// A form-level message in a wash box. An error uses the logic-gap wash, and the info tone the active wash.
export function AuthAlert({ id, tone = 'error', children }: { id?: string; tone?: 'error' | 'info'; children: ReactNode }) {
  return (
    <p
      id={id}
      role={tone === 'error' ? 'alert' : undefined}
      className={cn(
        'rounded-[5px] px-3 py-2.5 text-[13px] leading-[1.42]',
        tone === 'error' ? 'bg-parchment-logic-gap-wash text-parchment-destructive-ink' : 'bg-parchment-active-wash text-parchment-ink',
      )}
    >
      {children}
    </p>
  )
}

type AuthFieldProps = Omit<React.ComponentProps<typeof Input>, 'id'> & {
  id: string
  label: string
  error?: string
  // Set when a form-level message (not this field's own error) explains the failure. It sets aria-invalid but keeps
  // the border normal, as the pen draws a wrong sign-in.
  invalid?: boolean
  describedBy?: string
}

// A labelled input, 42 px high. A field's own error strokes the border in destructive ink and shows under the field.
// aria-invalid and aria-describedby point at the error and any form-level message, so assistive technology reads each.
export function AuthField({ id, label, error, invalid, describedBy, ...input }: AuthFieldProps) {
  const busy = useContext(AuthBusy)
  const errorId = error ? `${id}-error` : undefined
  const ids = [describedBy, errorId].filter(Boolean).join(' ')
  const isInvalid = Boolean(error) || Boolean(invalid)
  return (
    <div className="flex flex-col gap-[5px]">
      <label htmlFor={id} className="text-[12px] font-semibold text-parchment-ink">
        {label}
      </label>
      <Input
        id={id}
        aria-invalid={isInvalid ? true : undefined}
        aria-describedby={ids || undefined}
        className={cn(
          'h-[42px] rounded-[5px] border-parchment-rule px-3 text-[13px] text-parchment-ink placeholder:text-parchment-muted-ink focus-visible:ring-2 focus-visible:ring-ring/50 md:text-[13px]',
          busy ? 'bg-parchment-secondary-paper' : 'bg-parchment-sheet',
          // An invalid field keeps a neutral border and no ring at rest. Focus still shows the ring: the combined
          // variant is more specific than the focus-visible one, so it wins over aria-invalid:ring-0.
          'aria-invalid:border-parchment-rule aria-invalid:ring-0 aria-invalid:focus-visible:ring-2 aria-invalid:focus-visible:ring-ring/50',
          error ? 'border-parchment-destructive-ink aria-invalid:border-parchment-destructive-ink' : '',
        )}
        {...input}
      />
      {error ? (
        <p id={errorId} className="text-[13px] text-parchment-destructive-ink">
          {error}
        </p>
      ) : null}
    </div>
  )
}

// A form. aria-busy marks the form while a request is in flight, and a busy form ignores submit.
export function AuthForm({
  busy,
  onSubmit,
  children,
}: {
  busy?: boolean
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void
  children: ReactNode
}) {
  return (
    <AuthBusy.Provider value={Boolean(busy)}>
      <form
        noValidate
        aria-busy={busy ? true : undefined}
        className="flex flex-col gap-[14px]"
        onSubmit={(event) => {
          event.preventDefault()
          if (!busy) onSubmit?.(event)
        }}
      >
        {children}
      </form>
    </AuthBusy.Provider>
  )
}

// The submit control, 42 px high. Disabled it shows the count wash with muted text. While busy it stays accent and
// shows a spinner before busyLabel. The pressed style is set here, not in the shared Button, so other screens are unchanged.
export function AuthSubmit({
  children,
  disabled,
  busy,
  busyLabel,
  autoFocus,
}: {
  children: ReactNode
  disabled?: boolean
  busy?: boolean
  busyLabel?: string
  autoFocus?: boolean
}) {
  return (
    <Button
      type="submit"
      className={cn(
        'h-[42px] w-full rounded-[5px] text-[13px] focus-visible:ring-2 focus-visible:ring-ring/50 active:bg-primary/80',
        'disabled:bg-parchment-count-wash disabled:text-parchment-muted-ink disabled:opacity-100',
        busy && 'disabled:bg-parchment-accent disabled:text-parchment-sheet',
      )}
      disabled={disabled}
      autoFocus={autoFocus}
    >
      {busy ? (
        <>
          <LoaderCircle aria-hidden="true" className="size-[15px] animate-spin" />
          {busyLabel ?? children}
        </>
      ) : (
        children
      )}
    </Button>
  )
}

// A text action (link-style), 26 px high with the pen's 5 px padding and the focus-visible ring the handoff asks for.
// React does not focus an <a> for autoFocus, so the link is focused in an effect.
export function AuthLink({ children, href, autoFocus }: { children: ReactNode; href: string; autoFocus?: boolean }) {
  const ref = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    if (autoFocus) ref.current?.focus()
  }, [autoFocus])
  return (
    <a
      ref={ref}
      href={href}
      className="self-start rounded-sm py-[5px] text-[13px] font-semibold text-parchment-accent underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      {children}
    </a>
  )
}
