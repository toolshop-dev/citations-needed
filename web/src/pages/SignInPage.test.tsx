import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { SignInPage } from "@/pages/SignInPage"
import { signIn } from "@/lib/sign-in"
import type { SessionStatus } from "@/lib/session"
import { json, stubApi } from "@/test/fake-api"

vi.mock("@/lib/sign-in", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/sign-in")>()
  return { ...actual, signIn: vi.fn(actual.signIn) }
})

const email = () => screen.getByLabelText("Email") as HTMLInputElement
const password = () => screen.getByLabelText("Password") as HTMLInputElement
const submit = () => screen.getByRole("button", { name: "Sign in" }) as HTMLButtonElement

function type(input: HTMLInputElement, value: string) {
  fireEvent.change(input, { target: { value } })
}
function enter(input: HTMLInputElement) {
  fireEvent.keyDown(input, { key: "Enter" })
}
// Lets pending promises (the fetch and the JSON body) settle inside act, with fake timers too.
async function settle() {
  await act(async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve()
  })
}
function fillBoth(value = "name@example.com", secret = "correct-horse-battery") {
  type(email(), value)
  type(password(), secret)
}

beforeEach(() => {
  window.location.hash = "#/login"
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  window.location.hash = ""
})

describe("criterion A: the submit button needs both fields to have text", () => {
  it("is disabled while either field is empty and enabled once both have text", () => {
    stubApi({})
    render(<SignInPage />)
    expect(submit().disabled).toBe(true)
    type(email(), "name@example.com")
    expect(submit().disabled).toBe(true)
    type(password(), "secret")
    expect(submit().disabled).toBe(false)
  })
})

describe("criterion B: empty fields are reported on submit, without a request", () => {
  it("Enter in an empty email field shows 'Enter your email address.' and sends nothing", () => {
    const fn = stubApi({})
    render(<SignInPage />)
    enter(email())
    expect(screen.getByText("Enter your email address.")).toBeTruthy()
    expect(fn).not.toHaveBeenCalled()
  })

  it("Enter with an empty password shows 'Enter your password.' on the password field and sends nothing", () => {
    const fn = stubApi({})
    render(<SignInPage />)
    type(email(), "name@example.com")
    enter(password())
    expect(screen.getByText("Enter your password.")).toBeTruthy()
    expect(password().getAttribute("aria-invalid")).toBe("true")
    expect(fn).not.toHaveBeenCalled()
  })

  it("a malformed email shows the format message and sends nothing", () => {
    const fn = stubApi({})
    render(<SignInPage />)
    type(email(), "name@example")
    type(password(), "secret")
    enter(password())
    expect(screen.getByText("Enter an email address in the right format.")).toBeTruthy()
    expect(fn).not.toHaveBeenCalled()
  })
})

describe("criterion C: Enter in either field submits", () => {
  it("Enter in the password field with both filled posts the form", async () => {
    const fn = stubApi({ "POST /api/sign-in": () => json({ status: "ok" }) })
    render(<SignInPage />)
    fillBoth()
    enter(password())
    await settle()
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it("Enter in the email field with both filled posts the form", async () => {
    const fn = stubApi({ "POST /api/sign-in": () => json({ status: "ok" }) })
    render(<SignInPage />)
    fillBoth()
    enter(email())
    await settle()
    expect(fn).toHaveBeenCalledTimes(1)
  })
})

describe("criterion D: a successful sign-in posts JSON and goes to the arguments list", () => {
  it("posts {email, password} with same-origin credentials, then navigates to #/arguments", async () => {
    const fn = stubApi({ "POST /api/sign-in": () => json({ status: "ok" }) })
    render(<SignInPage />)
    fillBoth("name@example.com", "secret")
    fireEvent.click(submit())
    await settle()
    const [path, init] = fn.mock.calls[0] as unknown as [string, RequestInit]
    expect(path).toBe("/api/sign-in")
    expect(init.credentials).toBe("same-origin")
    expect(JSON.parse(String(init.body))).toEqual({ email: "name@example.com", password: "secret" })
    expect(window.location.hash).toBe("#/arguments")
  })
})

describe("criteria 3 and E: a wrong password is linked to both fields and keeps the email", () => {
  beforeEach(() => {
    stubApi({ "POST /api/sign-in": () => json({ error: "invalid_credentials" }, 401) })
  })

  it("shows 'Email or password is not right' and marks both fields invalid and described by it", async () => {
    render(<SignInPage />)
    fillBoth("name@example.com", "wrong")
    fireEvent.click(submit())
    await settle()
    const alert = screen.getByText("Email or password is not right")
    for (const field of [email(), password()]) {
      expect(field.getAttribute("aria-invalid")).toBe("true")
      const ids = (field.getAttribute("aria-describedby") ?? "").split(/\s+/)
      expect(ids).toContain(alert.id)
    }
  })

  it("keeps the typed email and clears the password", async () => {
    render(<SignInPage />)
    fillBoth("name@example.com", "wrong")
    fireEvent.click(submit())
    await settle()
    expect(email().value).toBe("name@example.com")
    expect(password().value).toBe("")
  })
})

describe("criterion 3: an inline validation error is linked to its field", () => {
  it("an empty email is aria-invalid and described by its message", () => {
    stubApi({})
    render(<SignInPage />)
    enter(email())
    const ids = (email().getAttribute("aria-describedby") ?? "").split(/\s+/)
    expect(email().getAttribute("aria-invalid")).toBe("true")
    expect(ids.map((id) => document.getElementById(id)?.textContent)).toContain("Enter your email address.")
  })
})

describe("criterion F: rate limited shows a countdown that disables the button until it ends", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  it("ticks down once a second from the Retry-After wait, then re-enables the button", async () => {
    stubApi({ "POST /api/sign-in": () => json({ error: "rate_limited", retryAfter: 2 }, 429) })
    render(<SignInPage />)
    fillBoth()
    fireEvent.click(submit())
    await settle()
    expect(screen.getByText("Too many attempts. Try again in a few minutes.")).toBeTruthy()
    expect(screen.getByText("Try again in 00:02")).toBeTruthy()
    expect(submit().disabled).toBe(true)
    act(() => vi.advanceTimersByTime(1000))
    expect(screen.getByText("Try again in 00:01")).toBeTruthy()
    expect(submit().disabled).toBe(true)
    act(() => vi.advanceTimersByTime(1000))
    expect(screen.queryByText(/Try again in 00:/)).toBeNull()
    expect(submit().disabled).toBe(false)
  })

  it("starts at 02:14 when WorkOS gave no wait", async () => {
    stubApi({ "POST /api/sign-in": () => json({ error: "rate_limited", retryAfter: null }, 429) })
    render(<SignInPage />)
    fillBoth()
    fireEvent.click(submit())
    await settle()
    expect(screen.getByText("Try again in 02:14")).toBeTruthy()
  })

  it("clears its interval on unmount", async () => {
    stubApi({ "POST /api/sign-in": () => json({ error: "rate_limited", retryAfter: 30 }, 429) })
    const { unmount } = render(<SignInPage />)
    fillBoth()
    fireEvent.click(submit())
    await settle()
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe("criterion G: any other failure shows the connection message and keeps the email", () => {
  it("a network failure shows the message and keeps the email", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))))
    render(<SignInPage />)
    fillBoth("name@example.com", "secret")
    fireEvent.click(submit())
    await settle()
    expect(screen.getByText("Could not sign in. Check your connection and try again.")).toBeTruthy()
    expect(email().value).toBe("name@example.com")
  })

  it("a 503 shows the same message", async () => {
    stubApi({ "POST /api/sign-in": () => json({ error: "unavailable" }, 503) })
    render(<SignInPage />)
    fillBoth()
    fireEvent.click(submit())
    await settle()
    expect(screen.getByText("Could not sign in. Check your connection and try again.")).toBeTruthy()
  })
})

const VERIFY_403 = { error: "email_verification_required", pendingAuthenticationToken: "pat_1", userId: "wos_alice", requestId: "req-1" }
const codeBoxes = () => within(screen.getByRole("group", { name: "Verification code" })).getAllByRole("textbox") as HTMLInputElement[]
const verifyButton = () => screen.getByRole("button", { name: /^Verify/ }) as HTMLButtonElement
const CONNECTION = "Could not sign in. Check your connection and try again."

describe("the page posts through signInWithPassword, not signIn", () => {
  beforeEach(() => {
    vi.mocked(signIn).mockClear()
  })

  it("posts the trimmed email and the password without calling signIn", async () => {
    const fn = stubApi({ "POST /api/sign-in": () => json({ status: "ok" }) })
    render(<SignInPage />)
    type(email(), "  name@example.com ")
    type(password(), "secret")
    fireEvent.click(submit())
    await settle()
    expect(signIn).not.toHaveBeenCalled()
    expect(JSON.parse(String((fn.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toEqual({ email: "name@example.com", password: "secret" })
  })
})

describe("a 200 leaves the screen through onSignedIn", () => {
  it("calls onSignedIn and does not navigate when a handler is given", async () => {
    stubApi({ "POST /api/sign-in": () => json({ status: "ok" }) })
    const onSignedIn = vi.fn(async (): Promise<SessionStatus> => "signed-in")
    render(<SignInPage onSignedIn={onSignedIn} />)
    fillBoth()
    fireEvent.click(submit())
    await settle()
    expect(onSignedIn).toHaveBeenCalledTimes(1)
    expect(window.location.hash).toBe("#/login")
  })
})

describe("a verification answer shows the code screen in place of the sign-in form", () => {
  it("renders the Email verification code screen and no longer the sign-in form", async () => {
    stubApi({ "POST /api/sign-in": () => json(VERIFY_403, 403) })
    render(<SignInPage />)
    fillBoth()
    fireEvent.click(submit())
    await settle()
    expect(screen.getByRole("heading", { name: "Email verification code" })).toBeTruthy()
    expect(screen.queryByLabelText("Email")).toBeNull()
    expect(screen.queryByText(CONNECTION)).toBeNull()
  })

  it("a correct code completes sign-in through onSignedIn, as the ok branch does", async () => {
    const onSignedIn = vi.fn(async (): Promise<SessionStatus> => "signed-in")
    const fn = stubApi({
      "POST /api/sign-in": () => json(VERIFY_403, 403),
      "POST /api/sign-in/verify": (req) => ((req.body as { code: string }).code === "483206" ? json({ status: "ok" }) : json({}, 500)),
    })
    render(<SignInPage onSignedIn={onSignedIn} />)
    fillBoth()
    fireEvent.click(submit())
    await settle()
    "483206".split("").forEach((digit, i) => fireEvent.change(codeBoxes()[i], { target: { value: digit } }))
    fireEvent.click(verifyButton())
    await settle()
    const verifyCall = fn.mock.calls.find(([path]) => String(path) === "/api/sign-in/verify")
    expect(JSON.parse(String(verifyCall?.[1]?.body))).toEqual({ pendingAuthenticationToken: "pat_1", code: "483206" })
    expect(onSignedIn).toHaveBeenCalledTimes(1)
  })

  it("a verified code whose session check is unavailable shows the connection message on the code screen", async () => {
    const onSignedIn = vi.fn(async (): Promise<SessionStatus> => "unavailable")
    stubApi({
      "POST /api/sign-in": () => json(VERIFY_403, 403),
      "POST /api/sign-in/verify": () => json({ status: "ok" }),
    })
    render(<SignInPage onSignedIn={onSignedIn} />)
    fillBoth()
    fireEvent.click(submit())
    await settle()
    "483206".split("").forEach((digit, i) => fireEvent.change(codeBoxes()[i], { target: { value: digit } }))
    fireEvent.click(verifyButton())
    await settle()
    expect(onSignedIn).toHaveBeenCalledTimes(1)
    expect(screen.getByRole("heading", { name: "Email verification code" })).toBeTruthy()
    expect(screen.getByRole("alert").textContent).toBe("Could not verify the code. Check your connection and try again.")
  })

  it("a correct code that the session check finds signed-out keeps the code screen with the connection message", async () => {
    const onSignedIn = vi.fn(async (): Promise<SessionStatus> => "signed-out")
    stubApi({
      "POST /api/sign-in": () => json(VERIFY_403, 403),
      "POST /api/sign-in/verify": () => json({ status: "ok" }),
    })
    render(<SignInPage onSignedIn={onSignedIn} />)
    fillBoth()
    fireEvent.click(submit())
    await settle()
    "483206".split("").forEach((digit, i) => fireEvent.change(codeBoxes()[i], { target: { value: digit } }))
    fireEvent.click(verifyButton())
    await settle()
    expect(screen.getByRole("alert").textContent).toBe("Could not verify the code. Check your connection and try again.")
    expect(screen.queryByLabelText("Email")).toBeNull()
  })
})

describe("a second submit while the completion is pending", () => {
  it("posts sign-in once while onSignedIn has not finished", async () => {
    const fn = stubApi({ "POST /api/sign-in": () => json({ status: "ok" }) })
    let finish: (status: SessionStatus) => void = () => {}
    const onSignedIn = vi.fn(() => new Promise<SessionStatus>((resolve) => (finish = resolve)))
    render(<SignInPage onSignedIn={onSignedIn} />)
    fillBoth()
    fireEvent.click(submit())
    await settle()
    expect(onSignedIn).toHaveBeenCalledTimes(1)
    enter(password())
    await settle()
    expect(fn).toHaveBeenCalledTimes(1)
    finish("signed-in")
  })
})

describe("other refusals keep their existing alerts", () => {
  it("a 403 not_permitted shows the connection message", async () => {
    stubApi({ "POST /api/sign-in": () => json({ error: "not_permitted" }, 403) })
    render(<SignInPage />)
    fillBoth()
    fireEvent.click(submit())
    await settle()
    expect(screen.getByText(CONNECTION)).toBeTruthy()
  })

  it("a 429 with no wait in the body counts down from the Retry-After header", async () => {
    stubApi({
      "POST /api/sign-in": () =>
        new Response(JSON.stringify({ error: "rate_limited" }), { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "45" } }),
    })
    render(<SignInPage />)
    fillBoth()
    fireEvent.click(submit())
    await settle()
    expect(screen.getByText("Try again in 00:45")).toBeTruthy()
  })
})
