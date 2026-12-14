// The email-verification step of a password sign-in, as a container: it holds the six digits, the request in flight,
// and the resend countdown, and maps them to one presentation state for EmailVerificationCodeScreen. It renders
// nothing unless the caller passes a pending verification (the 403 from POST /api/sign-in). It is not mounted by any
// page here: the sign-in page (#72) passes the pending verification in and gets onVerified when WorkOS accepts the code.
import { useEffect, useState } from "react"
import { ApiError, resendSignInCode, verifySignInCode } from "@/lib/api"
import { EmailVerificationCodeScreen, type EmailVerificationCodeState } from "./email-verification-code"

export type PendingVerification = { pendingAuthenticationToken: string; userId: string }

// WorkOS has just sent the code when this screen opens, so the first resend waits this many seconds.
const RESEND_SECONDS = 30
const EMPTY = ["", "", "", "", "", ""]

type Phase = "idle" | "verifying" | "resending" | "wrongCode" | "networkError" | "resendFailed" | "resendSent"

export function EmailVerificationCodeFlow({
  pendingVerification,
  onVerified,
  resendSeconds = RESEND_SECONDS,
}: {
  pendingVerification?: PendingVerification
  // Called once, when WorkOS accepts the code and the session cookie is set. The screen stays in Submitting until it
  // settles. Resolving false means the sign-in did not complete, and the screen shows the connection error.
  onVerified: () => boolean | void | Promise<boolean | void>
  // Seconds until the first resend is allowed. Defaults to the countdown that starts when the code is sent.
  resendSeconds?: number
}) {
  const [values, setValues] = useState<string[]>(EMPTY)
  const [phase, setPhase] = useState<Phase>("idle")
  const [countdown, setCountdown] = useState(resendSeconds)

  useEffect(() => {
    if (countdown <= 0) return
    const timer = setTimeout(() => setCountdown((seconds) => seconds - 1), 1000)
    return () => clearTimeout(timer)
  }, [countdown])

  if (!pendingVerification) return null

  const complete = values.every((v) => v !== "")
  const busy = phase === "verifying" || phase === "resending"

  // Typing again clears a wrong-code or network message, so the screen does not keep blaming an old attempt.
  const changeValues = (next: string[]) => {
    setValues(next)
    if (phase === "wrongCode" || phase === "networkError") setPhase("idle")
  }

  const verify = async () => {
    if (!complete || busy) return
    setPhase("verifying")
    try {
      await verifySignInCode(pendingVerification.pendingAuthenticationToken, values.join(""))
    } catch (error) {
      // The server answers invalid_code for a code WorkOS refuses (inferred; see classifyVerifyError on the server).
      // Anything else, including a network failure, is shown as a service or connection error.
      setPhase(error instanceof ApiError && error.serverMessage === "invalid_code" ? "wrongCode" : "networkError")
      return
    }
    // An accepted code stays in Submitting while the completion runs, so Verify cannot post the code again.
    if ((await onVerified()) === false) setPhase("networkError")
  }

  const resend = async () => {
    if (busy || countdown > 0) return
    setPhase("resending")
    try {
      await resendSignInCode()
      setPhase("resendSent")
      setCountdown(RESEND_SECONDS)
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        // WorkOS says a code was sent too recently: the screen shows the countdown instead of an error.
        setPhase("idle")
        setCountdown(RESEND_SECONDS)
      } else {
        setPhase("resendFailed")
      }
    }
  }

  const state: EmailVerificationCodeState =
    phase === "verifying"
      ? "Submitting"
      : phase === "resending"
        ? "Resending"
        : phase === "wrongCode"
          ? "WrongCode"
          : phase === "networkError"
            ? "NetworkOrServiceError"
            : phase === "resendFailed"
              ? "ResendFailed"
              : phase === "resendSent"
                ? "ResendSent"
                : countdown > 0
                  ? "ResendTooSoon"
                  : complete
                    ? "Ready"
                    : "Empty"

  return (
    <EmailVerificationCodeScreen
      state={state}
      values={values}
      onValuesChange={changeValues}
      onSubmit={verify}
      onResend={resend}
      resendSeconds={countdown}
    />
  )
}
