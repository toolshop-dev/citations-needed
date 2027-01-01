import { useEffect, useRef, type FormEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { BrandLockup } from '@/components/design/logo'

// The shared frame of every authentication screen: brand, heading, optional intro, then the body.
export function AuthShell({ heading, intro, children }: { heading: string; intro?: string; children?: ReactNode }) {
  return (
    <main className="flex min-h-svh flex-col items-center bg-parchment-paper px-[18px] py-12 text-parchment-ink md:py-20">
      <div className="flex w-full max-w-[354px] flex-col gap-6">
        <BrandLockup variant="standard" />
        <h1 className="font-heading text-[36px] leading-[1.08] md:text-[42px]">{heading}</h1>
        {intro ? <p className="text-[14px] text-parchment-muted-ink">{intro}</p> : null}
        {children}
      </div>
    </main>
  )
}

// A form-level message. Role alert is used for errors the user must act on.
export function AuthAlert({ id, tone = 'error', children }: { id?: string; tone?: 'error' | 'info'; children: ReactNode }) {
  return (
    <p
      id={id}
      role={tone === 'error' ? 'alert' : undefined}
      className={tone === 'error' ? 'text-[13px] text-parchment-destructive-ink' : 'text-[13px] text-parchment-muted-ink'}
    >
      {children}
    </p>
  )
}

type AuthFieldProps = Omit<React.ComponentProps<typeof Input>, 'id'> & {
  id: string
  label: string
  hint?: string
  error?: string
  // Set when a form-level message (not this field's own error) explains the failure.
  invalid?: boolean
  describedBy?: string
}

// A labelled input. An error or an invalid flag sets aria-invalid, and aria-describedby points at the
// hint, the error and any form-level message, so assistive technology reads each one with the field.
export function AuthField({ id, label, hint, error, invalid, describedBy, ...input }: AuthFieldProps) {
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const ids = [describedBy, hintId, errorId].filter(Boolean).join(' ')
  const isInvalid = Boolean(error) || Boolean(invalid)
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium text-parchment-ink">
        {label}
      </label>
      <Input
        id={id}
        aria-invalid={isInvalid ? true : undefined}
        aria-describedby={ids || undefined}
        className="h-10 border-parchment-rule bg-parchment-sheet px-3 text-[15px] text-parchment-ink focus-visible:ring-2 focus-visible:ring-ring/50"
        {...input}
      />
      {hint ? (
        <p id={hintId} className="text-[12px] text-parchment-muted-ink">
          {hint}
        </p>
      ) : null}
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
    <form
      noValidate
      aria-busy={busy ? true : undefined}
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (!busy) onSubmit?.(event)
      }}
    >
      {children}
    </form>
  )
}

// The submit control. Its pressed style is set here, not in the shared Button, so other screens are unchanged.
export function AuthSubmit({ children, disabled, autoFocus }: { children: ReactNode; disabled?: boolean; autoFocus?: boolean }) {
  return (
    <Button
      type="submit"
      className="h-10 w-full text-[14px] focus-visible:ring-2 focus-visible:ring-ring/50 active:bg-primary/80"
      disabled={disabled}
      autoFocus={autoFocus}
    >
      {children}
    </Button>
  )
}

// A text action (link-style) with the focus-visible ring the handoff asks for.
// React does not focus an <a> for autoFocus, so the link is focused in an effect.
export function AuthLink({ children, href = '#', autoFocus }: { children: ReactNode; href?: string; autoFocus?: boolean }) {
  const ref = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    if (autoFocus) ref.current?.focus()
  }, [autoFocus])
  return (
    <a
      ref={ref}
      href={href}
      className="self-start rounded-sm text-[13px] font-medium text-parchment-accent underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      {children}
    </a>
  )
}
