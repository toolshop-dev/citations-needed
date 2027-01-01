import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { json, stubApi } from "@/test/fake-api"
import { EmailVerificationCodeFlow, type PendingVerification } from "./email-verification-code-flow"

const PENDING: PendingVerification = { pendingAuthenticationToken: "pat_1", userId: "wos_alice" }

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const boxes = () => within(screen.getByRole("group", { name: "Verification code" })).getAllByRole("textbox") as HTMLInputElement[]
const verifyButton = () => screen.getByRole("button", { name: /^Verify/ }) as HTMLButtonElement
const resendButton = () => screen.getByRole("button", { name: "Resend code" }) as HTMLButtonElement
const typeCode = (digits: string) => digits.split("").forEach((d, i) => fireEvent.change(boxes()[i], { target: { value: d } }))

describe("the verification flow renders only when WorkOS requires verification", () => {
  it("renders nothing when no pending verification is given, and makes no request", () => {
    const fetchMock = stubApi({})
    const { container } = render(<EmailVerificationCodeFlow onVerified={() => {}} />)
    expect(container.innerHTML).toBe("")
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe("the resend countdown", () => {
  it("keeps the resend control disabled until the countdown reaches zero", () => {
    vi.useFakeTimers()
    stubApi({})
    render(<EmailVerificationCodeFlow pendingVerification={PENDING} resendSeconds={3} onVerified={() => {}} />)
    expect(resendButton().disabled).toBe(true)
    expect(screen.getByText(/00:03/)).toBeTruthy()
    // One second per act: each tick re-renders, and the effect schedules the next tick.
    act(() => vi.advanceTimersByTime(1000))
    act(() => vi.advanceTimersByTime(1000))
    expect(resendButton().disabled).toBe(true)
    act(() => vi.advanceTimersByTime(1000))
    expect(resendButton().disabled).toBe(false)
  })
})

describe("the verify call", () => {
  it("submits the pending token and the six digits, and calls onVerified once when WorkOS accepts the code", async () => {
    const fetchMock = stubApi({ "POST /api/sign-in/verify": () => json({ status: "ok" }) })
    const onVerified = vi.fn()
    render(<EmailVerificationCodeFlow pendingVerification={PENDING} onVerified={onVerified} />)
    typeCode("483206")
    fireEvent.click(verifyButton())
    await waitFor(() => expect(onVerified).toHaveBeenCalledTimes(1))
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ pendingAuthenticationToken: "pat_1", code: "483206" })
  })

  it("a second Verify while onVerified is pending posts the code only once", async () => {
    const fetchMock = stubApi({ "POST /api/sign-in/verify": () => json({ status: "ok" }) })
    let finish: () => void = () => {}
    const onVerified = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)))
    render(<EmailVerificationCodeFlow pendingVerification={PENDING} onVerified={onVerified} />)
    typeCode("483206")
    fireEvent.click(verifyButton())
    await waitFor(() => expect(onVerified).toHaveBeenCalledTimes(1))
    fireEvent.click(verifyButton())
    await act(async () => {
      for (let i = 0; i < 10; i++) await Promise.resolve()
    })
    expect(fetchMock.mock.calls.filter(([path]) => String(path) === "/api/sign-in/verify")).toHaveLength(1)
    finish()
  })

  it("shows WrongCode for an invalid_code answer", async () => {
    stubApi({ "POST /api/sign-in/verify": () => json({ error: "invalid_code", requestId: "req-1" }, 400) })
    vi.spyOn(console, "error").mockImplementation(() => {})
    const onVerified = vi.fn()
    render(<EmailVerificationCodeFlow pendingVerification={PENDING} onVerified={onVerified} />)
    typeCode("000000")
    fireEvent.click(verifyButton())
    await waitFor(() => expect(screen.getByText("That code is not right. Check the email and try again.")).toBeTruthy())
    expect(onVerified).not.toHaveBeenCalled()
  })

  it("shows NetworkOrServiceError for a network failure", async () => {
    stubApi({
      "POST /api/sign-in/verify": () => {
        throw new TypeError("fetch failed")
      },
    })
    vi.spyOn(console, "error").mockImplementation(() => {})
    render(<EmailVerificationCodeFlow pendingVerification={PENDING} onVerified={() => {}} />)
    typeCode("483206")
    fireEvent.click(verifyButton())
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Could not verify the code. Check your connection and try again."))
  })

  it("a paste of a full code fills all six boxes", () => {
    stubApi({})
    render(<EmailVerificationCodeFlow pendingVerification={PENDING} onVerified={() => {}} />)
    fireEvent.paste(boxes()[0], { clipboardData: { getData: () => "483206" } })
    expect(boxes().map((b) => b.value)).toEqual(["4", "8", "3", "2", "0", "6"])
  })
})

describe("the resend call", () => {
  it("a successful resend shows ResendSent and starts the countdown again", async () => {
    const fetchMock = stubApi({ "POST /api/sign-in/resend": () => json({ status: "sent" }) })
    render(<EmailVerificationCodeFlow pendingVerification={PENDING} resendSeconds={0} onVerified={() => {}} />)
    fireEvent.click(resendButton())
    await waitFor(() => expect(screen.getByText("A new code has been sent.")).toBeTruthy())
    // The user is named by the wos-pending cookie, which the browser sends on its own: the body carries nothing.
    expect(fetchMock.mock.calls[0][1]?.body).toBeUndefined()
    expect(resendButton().disabled).toBe(true)
  })

  it("shows ResendFailed (an alert plus a retry control) when the resend fails", async () => {
    const fetchMock = stubApi({ "POST /api/sign-in/resend": () => json({ error: "unavailable", requestId: "req-2" }, 503) })
    vi.spyOn(console, "error").mockImplementation(() => {})
    render(<EmailVerificationCodeFlow pendingVerification={PENDING} resendSeconds={0} onVerified={() => {}} />)
    fireEvent.click(resendButton())
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("We could not send a new code. Try again."))
    expect(resendButton().disabled).toBe(false)
    // The retry control calls the resend again.
    fireEvent.click(resendButton())
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
  })

  it("shows ResendTooSoon with the countdown when WorkOS rate-limits the resend", async () => {
    stubApi({ "POST /api/sign-in/resend": () => json({ error: "rate_limited", retryAfter: 45, requestId: "req-3" }, 429) })
    vi.spyOn(console, "error").mockImplementation(() => {})
    render(<EmailVerificationCodeFlow pendingVerification={PENDING} resendSeconds={0} onVerified={() => {}} />)
    fireEvent.click(resendButton())
    await waitFor(() => expect(screen.getByText(/Resend available in/)).toBeTruthy())
    expect(resendButton().disabled).toBe(true)
  })
})

describe("the resend control after a successful resend", () => {
  it("is enabled again once the countdown ends, so a second code can be asked for", async () => {
    vi.useFakeTimers()
    stubApi({ "POST /api/sign-in/resend": () => json({ status: "sent" }) })
    render(<EmailVerificationCodeFlow pendingVerification={PENDING} resendSeconds={0} onVerified={() => {}} />)
    await act(async () => {
      fireEvent.click(resendButton())
    })
    expect(screen.getByText("A new code has been sent.")).toBeTruthy()
    expect(resendButton().disabled).toBe(true)

    // The countdown started by the resend runs out; the state is still ResendSent, but the control must be enabled.
    // Each second is its own act, so React re-renders and re-arms the countdown's timer between ticks.
    for (let second = 0; second < 30; second++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_000)
      })
    }
    expect(resendButton().disabled).toBe(false)
    expect(screen.queryByText(/Resend available in/)).toBeNull()
  })
})
