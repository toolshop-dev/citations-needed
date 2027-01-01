import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { SignInScreen } from "./sign-in"

afterEach(() => cleanup())

describe("forgot password link", () => {
  it("goes to /forgot-password", () => {
    render(<SignInScreen state="Empty" />)
    expect(screen.getByRole("link", { name: "Forgot password?" }).getAttribute("href")).toBe("/forgot-password")
  })
})

describe("criterion 2: too many attempts shows the countdown and disables the button", () => {
  it("the TooManyAttempts state shows the countdown text", () => {
    render(<SignInScreen state="TooManyAttempts" />)
    expect(screen.getByText("Try again in 02:14")).toBeTruthy()
  })

  it("the TooManyAttempts state disables the sign-in button", () => {
    render(<SignInScreen state="TooManyAttempts" />)
    expect((screen.getByRole("button", { name: "Sign in" }) as HTMLButtonElement).disabled).toBe(true)
  })
})
