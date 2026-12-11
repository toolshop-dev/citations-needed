import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthForm, AuthField, AuthSubmit } from './auth-shell'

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
