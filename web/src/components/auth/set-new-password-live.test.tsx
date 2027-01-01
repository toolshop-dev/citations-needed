import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { SetNewPasswordPage } from "@/components/auth/set-new-password"
import { json, stubApi } from "@/test/fake-api"

// Criteria 3 and 5 on the web: the live form gates submit on the rule, and reports the server's answer.
const STRONG = "correct-horse-battery-staple-9Q"

const newPassword = () => screen.getByLabelText("New password") as HTMLInputElement
const confirm = () => screen.getByLabelText("Confirm password") as HTMLInputElement
const submit = () => screen.getByRole("button", { name: /Set password|Setting password/ }) as HTMLButtonElement

function type(password: string, confirmation: string) {
  fireEvent.change(newPassword(), { target: { value: password } })
  fireEvent.change(confirm(), { target: { value: confirmation } })
}

beforeEach(() => {
  window.history.replaceState({}, "", "/set-password?token=tok_1")
  vi.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  window.history.replaceState({}, "", "/")
})

describe("criterion 3: the submit rule is enforced in the live form", () => {
  it("keeps submit disabled for a password under 10 characters, even a strong one", () => {
    stubApi({})
    render(<SetNewPasswordPage token="tok_1" />)
    type("Zq8!vT2#k", "Zq8!vT2#k")
    expect(submit().disabled).toBe(true)
  })

  it("keeps submit disabled for a weak password of 10 characters or more (score under 3)", () => {
    stubApi({})
    render(<SetNewPasswordPage token="tok_1" />)
    type("password12", "password12")
    expect(submit().disabled).toBe(true)
  })

  it("keeps submit disabled when the confirmation does not match, and says so", () => {
    stubApi({})
    render(<SetNewPasswordPage token="tok_1" />)
    type(STRONG, `${STRONG}-x`)
    expect(submit().disabled).toBe(true)
    expect(screen.getByText("Passwords do not match.")).toBeTruthy()
  })

  it("enables submit for a strong password of 10 characters or more with a matching confirmation", () => {
    stubApi({})
    render(<SetNewPasswordPage token="tok_1" />)
    type(STRONG, STRONG)
    expect(submit().disabled).toBe(false)
    expect(screen.getByRole("status").textContent).toBe("Very strong")
  })
})

describe("criterion 3: the live form calls confirmPasswordReset and shows the answer", () => {
  it("sends the token from the URL and the new password, then shows Password accepted with a Sign in link to /login", async () => {
    const fetchMock = stubApi({ "POST /api/password-reset/confirm": () => json({ status: "ok" }) })
    render(<SetNewPasswordPage token="tok_1" />)
    type(STRONG, STRONG)
    fireEvent.click(submit())

    expect(await screen.findByRole("heading", { name: "Password set" })).toBeTruthy()
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toBe("/api/password-reset/confirm")
    expect(JSON.parse(String(init?.body))).toEqual({ token: "tok_1", newPassword: STRONG })
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/login")
  })

  it("shows the expired or used link message when the server says expired_or_used_link", async () => {
    stubApi({ "POST /api/password-reset/confirm": () => json({ error: "expired_or_used_link" }, 400) })
    render(<SetNewPasswordPage token="tok_1" />)
    type(STRONG, STRONG)
    fireEvent.click(submit())

    expect(await screen.findByText("This link has expired. Request a new one.")).toBeTruthy()
    expect(screen.getByRole("link", { name: "Forgot password" }).getAttribute("href")).toBe("/forgot-password")
  })

  it("shows the service error when the request cannot be sent", async () => {
    stubApi({
      "POST /api/password-reset/confirm": () => {
        throw new TypeError("Failed to fetch")
      },
    })
    render(<SetNewPasswordPage token="tok_1" />)
    type(STRONG, STRONG)
    fireEvent.click(submit())

    expect(await screen.findByText("Could not set the password. Check your connection and try again.")).toBeTruthy()
    expect(submit().disabled).toBe(false)
  })

  it("disables submit and marks the form busy while the request is in flight", async () => {
    let finish!: () => void
    stubApi({
      "POST /api/password-reset/confirm": () =>
        new Promise<Response>((resolve) => {
          finish = () => resolve(json({ status: "ok" }))
        }),
    })
    const { container } = render(<SetNewPasswordPage token="tok_1" />)
    type(STRONG, STRONG)
    fireEvent.click(submit())

    await waitFor(() => expect(container.querySelector('[aria-busy="true"]')).not.toBeNull())
    expect(screen.getByRole("button", { name: "Setting password…" }).hasAttribute("disabled")).toBe(true)
    finish()
    expect(await screen.findByRole("heading", { name: "Password set" })).toBeTruthy()
  })
})

describe("criterion 3: a page without a token is the expired or used link state", () => {
  it("shows the expired or used link message when there is no token in the URL", () => {
    stubApi({})
    render(<SetNewPasswordPage token={null} />)
    expect(screen.getByText("This link has expired. Request a new one.")).toBeTruthy()
  })
})

describe("the length rule counts characters, not UTF-16 code units", () => {
  it("does not count five emoji as ten characters: the hint is not met, the field is invalid, submit stays disabled", () => {
    stubApi({})
    render(<SetNewPasswordPage token="tok_1" />)
    const fiveEmoji = "\u{1F409}\u{1F984}\u{1F30B}\u{1F3B2}\u{1F680}"
    type(fiveEmoji, fiveEmoji)
    expect(screen.queryByText("At least 10 characters · met")).toBeNull()
    expect(screen.getByText("At least 10 characters · not met")).toBeTruthy()
    expect(newPassword().getAttribute("aria-invalid")).toBe("true")
    expect(submit().disabled).toBe(true)
  })
})

describe("weak-password guidance on the live form", () => {
  it("is a paragraph under the meter, not the field's error, for a weak password of 10 characters or more", () => {
    stubApi({})
    render(<SetNewPasswordPage token="tok_1" />)
    type("password12", "password12")
    expect(screen.getByText("Choose a stronger password. Avoid common words and patterns.")).toBeTruthy()
    expect(newPassword().getAttribute("aria-invalid")).toBeNull()
    expect(newPassword().getAttribute("aria-describedby")).toContain("new-password-guidance")
  })
})
