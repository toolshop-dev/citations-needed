import { useState } from "react"
import { signIn } from "@/lib/api"
import { AuthAlert, AuthField, AuthForm, AuthShell, AuthSubmit } from "./auth-shell"

// The live sign-in page at /login. It posts the email and password to /api/sign-in. Success goes to the app;
// a refusal is shown on the form. The server's answer is mapped here, never shown as it arrives.
const ALERT_ID = "sign-in-alert"

type Failure = "wrong" | "limited" | "failed"

const MESSAGE: Record<Failure, string> = {
  wrong: "Email or password is not right",
  limited: "Too many attempts. Try again in a few minutes.",
  failed: "Could not sign in. Check your connection and try again.",
}

export function SignInPage() {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<Failure>()

  async function submit() {
    setBusy(true)
    setFailure(undefined)
    let status: number | undefined
    try {
      status = await signIn(email, password)
    } catch {
      status = undefined
    }
    if (status === 200) {
      // The form stays busy while the browser leaves for the app.
      window.location.assign("/")
      return
    }
    setBusy(false)
    setFailure(status === 401 ? "wrong" : status === 429 ? "limited" : "failed")
  }

  return (
    <AuthShell heading="Sign in">
      {failure ? <AuthAlert id={ALERT_ID}>{MESSAGE[failure]}</AuthAlert> : null}
      <AuthForm busy={busy} onSubmit={submit}>
        <AuthField
          id="sign-in-email"
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          invalid={failure === "wrong"}
          describedBy={failure === "wrong" ? ALERT_ID : undefined}
        />
        <AuthField
          id="sign-in-password"
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          invalid={failure === "wrong"}
          describedBy={failure === "wrong" ? ALERT_ID : undefined}
        />
        <AuthSubmit disabled={busy}>Sign in</AuthSubmit>
      </AuthForm>
    </AuthShell>
  )
}
