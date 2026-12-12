import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthForm, AuthField, AuthShell, AuthSubmit } from './auth-shell'
import { AccountNotAvailableScreen } from './account-not-available'
import { SignedOutScreen } from './signed-out'

afterEach(() => cleanup())

describe('round 1 finding 2: a busy form ignores submit', () => {
  it('submitting while busy does not call the submit handler', () => {
    const onSubmit = vi.fn()
    render(
      <AuthForm busy onSubmit={onSubmit}>
        <AuthField id="x" label="Email" />
        <AuthSubmit>Sign in</AuthSubmit>
      </AuthForm>,
    )
    fireEvent.submit(screen.getByRole('button', { name: 'Sign in' }).closest('form') as HTMLFormElement)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submitting when not busy calls the submit handler', () => {
    const onSubmit = vi.fn()
    render(
      <AuthForm onSubmit={onSubmit}>
        <AuthField id="x" label="Email" />
        <AuthSubmit>Sign in</AuthSubmit>
      </AuthForm>,
    )
    fireEvent.submit(screen.getByRole('button', { name: 'Sign in' }).closest('form') as HTMLFormElement)
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })
})

describe('criterion 4 and 5: auth shell and screens show the standard lockup', () => {
  it('AuthShell renders the standard lockup in place of the text brand line', () => {
    const { container } = render(<AuthShell heading="Sign in" />)
    const lockup = screen.getByRole('img', { name: 'Citations Needed' })
    expect(lockup.getAttribute('src')).toContain('C7qpIk.svg')
    expect(container.textContent).not.toContain('Citations Needed')
  })

  it('the signed-out screen renders the lockup', () => {
    render(<SignedOutScreen state="AfterSignOut" />)
    expect(screen.getByRole('img', { name: 'Citations Needed' }).getAttribute('src')).toContain('C7qpIk.svg')
  })

  it('the account-not-available screen renders the lockup', () => {
    render(<AccountNotAvailableScreen state="AccountNotPermitted" />)
    expect(screen.getByRole('img', { name: 'Citations Needed' }).getAttribute('src')).toContain('C7qpIk.svg')
  })
})
