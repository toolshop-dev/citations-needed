import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { ServiceUnavailableScreen } from "./service-unavailable"
import { AccountNotAvailableScreen } from "./account-not-available"
import { SignedOutScreen } from "./signed-out"

afterEach(() => cleanup())

describe("issue 75: the auth screens", () => {
  it("ServiceUnavailableScreen renders a Try again button that calls onRetry once when clicked", () => {
    const onRetry = vi.fn()
    render(<ServiceUnavailableScreen state="SignInServiceUnreachable" onRetry={onRetry} />)
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it("ServiceUnavailableScreen without onRetry renders no button", () => {
    render(<ServiceUnavailableScreen state="SignInServiceUnreachable" />)
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("AccountNotAvailableScreen shows the message with no button and no link", () => {
    render(<AccountNotAvailableScreen state="AccountNotPermitted" />)
    expect(screen.getByRole("heading", { name: "Account not available" })).toBeTruthy()
    expect(screen.getByText("This account can’t use Citations Needed.")).toBeTruthy()
    expect(screen.queryByRole("button")).toBeNull()
    expect(screen.queryByRole("link")).toBeNull()
  })

  it("the Sign in again link on the session-expired screen goes to #/sign-in", () => {
    render(<SignedOutScreen state="SessionExpired" />)
    expect(screen.getByRole("link", { name: "Sign in again" }).getAttribute("href")).toBe("#/sign-in")
  })
})
