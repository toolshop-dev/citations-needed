// The password sign-in request. POST /api/sign-in answers 200 on success, 401 for wrong credentials,
// 429 when rate limited (with a wait in the body and a Retry-After header), and anything else is a failure.

export type SignInResult =
  | { status: "ok" }
  | { status: "invalid" }
  | { status: "rate_limited"; retryAfter: number | null }
  | { status: "error" }

// A client-side check only: something before the @, something after it, a dot, and no spaces.
// The server checks only that the fields are non-empty strings.
export function validEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

// A wait in seconds from the body or the header; anything that is not a whole number of seconds is no wait.
function waitSeconds(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null
}

export async function signIn(email: string, password: string): Promise<SignInResult> {
  let res: Response
  try {
    res = await fetch("/api/sign-in", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    })
  } catch {
    return { status: "error" }
  }
  if (res.ok) return { status: "ok" }
  if (res.status === 401) return { status: "invalid" }
  if (res.status === 429) {
    const body = (await res.json().catch(() => null)) as { retryAfter?: unknown } | null
    const header = Number(res.headers.get("Retry-After"))
    const fromHeader = res.headers.get("Retry-After") === null ? null : waitSeconds(header)
    return { status: "rate_limited", retryAfter: waitSeconds(body?.retryAfter) ?? fromHeader }
  }
  return { status: "error" }
}
