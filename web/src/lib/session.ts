// Asks the server whether the browser holds a valid session. Called directly, not through request(): a 401 here
// means "signed out", not an expired session, so it must not trigger the expiry listeners.
export type SessionStatus = "signed-in" | "signed-out" | "unavailable"

// Never throws. An aborted check answers "unavailable" quietly: the screen that asked has moved on.
export async function checkSession(signal?: AbortSignal): Promise<SessionStatus> {
  let res: Response
  try {
    res = await fetch("/api/session", { signal })
  } catch (error) {
    // A DOMException is not always an Error instance, so the name is read directly.
    const name = typeof error === "object" && error !== null && "name" in error ? String(error.name) : "non-error"
    if (name !== "AbortError") console.error(`session check failed (${name})`)
    return "unavailable"
  }
  if (res.status === 200) return "signed-in"
  if (res.status === 401) return "signed-out"
  console.error(`session check failed: HTTP ${res.status}`)
  return "unavailable"
}
