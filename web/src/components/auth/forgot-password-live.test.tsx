import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { ForgotPasswordPage } from "@/components/auth/forgot-password"
import { CheckYourEmailScreen } from "@/components/auth/check-your-email"
import { json, stubApi } from "@/test/fake-api"

// Criteria 1 and 2 on the web: the form sends the request and goes to Check your email, and the page after it reads the same
// whether or not the account exists.
const CONFIRMATION = "If an account exists for that email address, we’ve sent a password reset link."

const emailField = () => screen.getByLabelText("Email") as HTMLInputElement
const send = () => screen.getByRole("button", { name: "Send reset link" })

beforeEach(() => {
  window.history.replaceState({}, "", "/forgot-password")
  vi.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  window.history.replaceState({}, "", "/")
})

describe("criterion 1: the live forgot-password form validates the email before it sends", () => {
  it("says the email is missing and sends nothing when the field is empty", () => {
    const fetchMock = stubApi({})
    render(<ForgotPasswordPage />)
    // The button is disabled while the field is empty, so Enter in the field is what asks for the email.
    expect((send() as HTMLButtonElement).disabled).toBe(true)
    fireEvent.keyDown(emailField(), { key: "Enter" })
    expect(screen.getByText("Enter your email address.")).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("says the format is wrong and sends nothing for a malformed email", () => {
    const fetchMock = stubApi({})
    render(<ForgotPasswordPage />)
    fireEvent.change(emailField(), { target: { value: "not-an-email" } })
    fireEvent.click(send())
    expect(screen.getByText("Enter an email address in the right format.")).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe("criterion 1 and 2: a sent request goes to Check your email", () => {
  for (const email of ["owner@example.test", "nobody@example.test"]) {
    it(`posts ${email} to the reset route and goes to /check-your-email, for an account that exists or not`, async () => {
      const fetchMock = stubApi({ "POST /api/password-reset": () => json({ status: "ok" }) })
      render(<ForgotPasswordPage />)
      fireEvent.change(emailField(), { target: { value: email } })
      fireEvent.click(send())

      await waitFor(() => expect(window.location.pathname).toBe("/check-your-email"))
      expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ email })
    })
  }

  it("the Check your email page reads the same confirmation for every email", () => {
    const { unmount } = render(<CheckYourEmailScreen state="ResetLinkRequested" />)
    expect(screen.getByText(CONFIRMATION)).toBeTruthy()
    unmount()
  })
})

describe("criterion 1: the server's refusals show on the form", () => {
  it("shows the too-many-requests message for a 429", async () => {
    stubApi({ "POST /api/password-reset": () => json({ error: "rate_limited", retryAfter: 30 }, 429) })
    render(<ForgotPasswordPage />)
    fireEvent.change(emailField(), { target: { value: "owner@example.test" } })
    fireEvent.click(send())
    expect(await screen.findByText("Too many requests. Try again in a few minutes.")).toBeTruthy()
    expect(window.location.pathname).toBe("/forgot-password")
  })

  it("shows the service error for a 503 and for a network failure", async () => {
    stubApi({ "POST /api/password-reset": () => json({ error: "unavailable" }, 503) })
    const { unmount } = render(<ForgotPasswordPage />)
    fireEvent.change(emailField(), { target: { value: "owner@example.test" } })
    fireEvent.click(send())
    expect(await screen.findByText("Could not send the reset link. Check your connection and try again.")).toBeTruthy()
    unmount()

    stubApi({
      "POST /api/password-reset": () => {
        throw new TypeError("Failed to fetch")
      },
    })
    render(<ForgotPasswordPage />)
    fireEvent.change(emailField(), { target: { value: "owner@example.test" } })
    fireEvent.click(send())
    expect(await screen.findByText("Could not send the reset link. Check your connection and try again.")).toBeTruthy()
  })
})

describe("criterion 1: Enter sends no more than the button does", () => {
  it("sends nothing more while a request is in flight", async () => {
    let answer: (response: Response) => void = () => {}
    const fetchMock = stubApi({
      "POST /api/password-reset": () =>
        new Promise<Response>((resolve) => {
          answer = resolve
        }),
    })
    render(<ForgotPasswordPage />)
    fireEvent.change(emailField(), { target: { value: "owner@example.test" } })
    fireEvent.click(send())
    fireEvent.keyDown(emailField(), { key: "Enter" })
    fireEvent.keyDown(emailField(), { key: "Enter" })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    answer(json({ status: "ok" }))
  })

  it("sends nothing after a rate limit, until the address is edited", async () => {
    const fetchMock = stubApi({ "POST /api/password-reset": () => json({ error: "rate_limited" }, 429) })
    render(<ForgotPasswordPage />)
    fireEvent.change(emailField(), { target: { value: "owner@example.test" } })
    fireEvent.click(send())
    expect(await screen.findByText("Too many requests. Try again in a few minutes.")).toBeTruthy()
    fireEvent.keyDown(emailField(), { key: "Enter" })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
