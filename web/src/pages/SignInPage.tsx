import { useEffect, useState } from "react"
import type { SessionStatus } from "@/lib/session"
import { SignInView, type SignInAlert } from "@/components/auth/sign-in"
import { navigate } from "@/lib/router"
import { signIn, validEmail } from "@/lib/sign-in"

// The wait when WorkOS gives no Retry-After: the pen's "02:14" example.
const DEFAULT_WAIT_SECONDS = 134

// Seconds as "MM:SS", e.g. 134 -> "02:14".
function clock(total: number): string {
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
}

// The live sign-in page: it holds both fields, posts them, and maps the answer to the view.
// onSignedIn, when given, takes over after a 200 answer: it re-checks the session and moves the user on, or says the session did not take.
export function SignInPage({ onSignedIn }: { onSignedIn?: () => Promise<SessionStatus | "stale"> } = {}) {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [emailError, setEmailError] = useState<string>()
  const [passwordError, setPasswordError] = useState<string>()
  const [alert, setAlert] = useState<SignInAlert>()
  const [busy, setBusy] = useState(false)
  // Seconds left before another attempt is allowed. The interval below runs only while this is above zero.
  const [waitLeft, setWaitLeft] = useState(0)
  const locked = waitLeft > 0
  const emailEmpty = email.trim() === ""
  const passwordEmpty = password === ""

  useEffect(() => {
    if (!locked) return
    const timer = setInterval(() => setWaitLeft((seconds) => Math.max(0, seconds - 1)), 1000)
    return () => clearInterval(timer)
  }, [locked])

  async function submit() {
    if (busy) return
    const nextEmailError = emailEmpty
      ? "Enter your email address."
      : validEmail(email.trim())
        ? undefined
        : "Enter an email address in the right format."
    const nextPasswordError = passwordEmpty ? "Enter your password." : undefined
    setEmailError(nextEmailError)
    setPasswordError(nextPasswordError)
    if (nextEmailError || nextPasswordError || locked) return

    setBusy(true)
    setAlert(undefined)
    const result = await signIn(email.trim(), password)
    setBusy(false)
    if (result.status === "ok") {
      if (!onSignedIn) navigate("/arguments")
      else if ((await onSignedIn()) === "signed-out") setAlert("network")
    } else if (result.status === "invalid") {
      setAlert("wrong")
      setPassword("")
    } else if (result.status === "rate_limited") {
      setAlert("tooMany")
      setWaitLeft(result.retryAfter ?? DEFAULT_WAIT_SECONDS)
    } else {
      setAlert("network")
    }
  }

  return (
    <SignInView
      email={email}
      password={password}
      onEmailChange={(value) => {
        setEmail(value)
        setEmailError(undefined)
      }}
      onPasswordChange={(value) => {
        setPassword(value)
        setPasswordError(undefined)
      }}
      onSubmit={submit}
      emailError={emailError}
      passwordError={passwordError}
      alert={alert}
      retryIn={locked ? clock(waitLeft) : undefined}
      busy={busy}
      submitDisabled={locked || emailEmpty || passwordEmpty}
    />
  )
}
