import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { SignInPage } from "./sign-in-page"

// The live sign-in form at /login: it posts JSON to /api/sign-in and maps the answer to a message.
const fetchMock = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>()
const realLocation = window.location
let assign: ReturnType<typeof vi.fn>

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal("fetch", fetchMock)
  assign = vi.fn()
  Object.defineProperty(window, "location", { configurable: true, value: { ...realLocation, assign } })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  Object.defineProperty(window, "location", { configurable: true, value: realLocation })
})

function fill(email = "owner@example.test", password = "correct horse") {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } })
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } })
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }))
}

describe("SignInPage", () => {
  it("posts the email and password as JSON to /api/sign-in", async () => {
    fetchMock.mockResolvedValue(new Response('{"status":"ok"}', { status: 200 }))
    render(<SignInPage />)
    fill()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe("/api/sign-in")
    expect(init?.method).toBe("POST")
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json")
    expect(JSON.parse(String(init?.body))).toEqual({ email: "owner@example.test", password: "correct horse" })
  })

  it("goes to / on 200", async () => {
    fetchMock.mockResolvedValue(new Response('{"status":"ok"}', { status: 200 }))
    render(<SignInPage />)
    fill()
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/"))
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it("shows 'Email or password is not right' on 401", async () => {
    fetchMock.mockResolvedValue(new Response('{"error":"invalid_credentials"}', { status: 401 }))
    render(<SignInPage />)
    fill()
    expect(await screen.findByText("Email or password is not right")).toBeTruthy()
    expect(assign).not.toHaveBeenCalled()
  })

  it("shows 'Too many attempts. Try again in a few minutes.' on 429", async () => {
    fetchMock.mockResolvedValue(new Response('{"error":"rate_limited"}', { status: 429 }))
    render(<SignInPage />)
    fill()
    expect(await screen.findByText("Too many attempts. Try again in a few minutes.")).toBeTruthy()
  })

  it("shows 'Could not sign in' on any other status", async () => {
    fetchMock.mockResolvedValue(new Response('{"error":"unavailable"}', { status: 503 }))
    render(<SignInPage />)
    fill()
    expect(await screen.findByText("Could not sign in. Check your connection and try again.")).toBeTruthy()
  })

  it("shows 'Could not sign in' when the request fails (network error)", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"))
    render(<SignInPage />)
    fill()
    expect(await screen.findByText("Could not sign in. Check your connection and try again.")).toBeTruthy()
    expect(assign).not.toHaveBeenCalled()
  })
})
