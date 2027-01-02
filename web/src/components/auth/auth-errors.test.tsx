import { cleanup, render, screen, within } from '@testing-library/react'
import { composeStories, setProjectAnnotations } from '@storybook/react'
import { afterEach, describe, expect, it } from 'vitest'
import * as previewModule from '../../../.storybook/preview'
import * as signIn from './sign-in.stories'
import * as forgot from './forgot-password.stories'
import * as setPassword from './set-new-password.stories'
import * as code from './email-verification-code.stories'

setProjectAnnotations([previewModule.default])
afterEach(() => cleanup())

// The six verification-code boxes, in order, inside the labelled group.
const codeBoxes = () => {
  const group = screen.getByRole('group', { name: 'Verification code' })
  return within(group).getAllByRole('textbox')
}

// Each form error: the story, the field it belongs to, and the message the field must describe.
const ERRORS: [string, Record<string, unknown>, string, string[], string][] = [
  ['sign-in', signIn, 'EmptyEmail', ['Email'], 'Enter your email address.'],
  ['sign-in', signIn, 'EmptyPassword', ['Password'], 'Enter your password.'],
  ['sign-in', signIn, 'BothFieldsEmpty', ['Email'], 'Enter your email address.'],
  ['sign-in', signIn, 'BothFieldsEmpty', ['Password'], 'Enter your password.'],
  ['sign-in', signIn, 'BadEmailFormat', ['Email'], 'Enter an email address in the right format.'],
  ['sign-in', signIn, 'WrongEmailOrPassword', ['Email', 'Password'], 'Email or password is not right'],
  ['forgot-password', forgot, 'EmptyEmail', ['Email'], 'Enter your email address.'],
  ['forgot-password', forgot, 'BadEmailFormat', ['Email'], 'Enter an email address in the right format.'],
  ['set-new-password', setPassword, 'PasswordUnder10Characters', ['New password'], 'At least 10 characters · not met'],
  ['set-new-password', setPassword, 'ConfirmPasswordDoesNotMatch', ['Confirm password'], 'Passwords do not match.'],
]

describe('criterion 5: form errors are linked to their fields', () => {
  for (const [file, mod, state, labels, message] of ERRORS) {
    for (const label of labels) {
      it(`${file} > ${state} > ${label} describes "${message}"`, () => {
        const composed = composeStories(mod as Parameters<typeof composeStories>[0]) as unknown as Record<string, React.FC>
        const Story = composed[state]
        render(<Story />)
        const input = screen.getByLabelText(label)
        expect(input.getAttribute('aria-invalid')).toBe('true')
        const ids = (input.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)
        const described = ids.map((id) => document.getElementById(id)?.textContent ?? '')
        expect(described).toContain(message)
      })
    }
  }

  // As the pen draws it, a weak password's guidance is a paragraph under the meter, not a field error: the field is not
  // marked invalid, but it still describes the guidance.
  it('set-new-password > TooWeak > New password describes the guidance without being marked invalid', () => {
    const composed = composeStories(setPassword as Parameters<typeof composeStories>[0]) as unknown as Record<string, React.FC>
    const Story = composed.TooWeak
    render(<Story />)
    const input = screen.getByLabelText('New password')
    expect(input.getAttribute('aria-invalid')).toBeNull()
    const ids = (input.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)
    const described = ids.map((id) => document.getElementById(id)?.textContent ?? '')
    expect(described).toContain('Choose a stronger password. Avoid common words and patterns.')
  })

  for (const [state, message] of [
    ['WrongCode', 'That code is not right. Check the email and try again.'],
    ['ExpiredCode', 'This code has expired. Resend it.'],
  ] as const) {
    it(`email-verification-code > ${state} marks all six boxes invalid and describes "${message}"`, () => {
      const composed = composeStories(code as Parameters<typeof composeStories>[0]) as unknown as Record<string, React.FC>
      const Story = composed[state]
      render(<Story />)
      const boxes = codeBoxes()
      expect(boxes).toHaveLength(6)
      for (const box of boxes) {
        expect(box.getAttribute('aria-invalid')).toBe('true')
        const ids = (box.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)
        expect(ids.map((id) => document.getElementById(id)?.textContent)).toContain(message)
      }
    })
  }

  it('ResendTooSoon links the resend control to the countdown without marking the code boxes invalid', () => {
    const composed = composeStories(code as Parameters<typeof composeStories>[0]) as unknown as Record<string, React.FC>
    render(<composed.ResendTooSoon />)
    const resend = screen.getByRole('button', { name: 'Resend code' })
    const ids = (resend.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)
    expect(ids.map((id) => document.getElementById(id)?.textContent)).toContain('Resend available in 00:24')
    for (const box of codeBoxes()) expect(box.getAttribute('aria-invalid')).not.toBe('true')
  })
})
