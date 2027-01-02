import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { EmailVerificationCodeScreen } from './email-verification-code'

afterEach(() => cleanup())

const codeBoxes = () => within(screen.getByRole('group', { name: 'Verification code' })).getAllByRole('textbox')
const classesOf = (el: Element) => el.className.split(/\s+/)

// The shared Input draws a pink ring (aria-invalid:ring-3) on an invalid box. The pen draws only the red border, so the
// code boxes must override it. The focus ring must still show on an invalid box that has focus.
describe('the code boxes draw the red border and no invalid ring', () => {
  for (const state of ['WrongCode', 'ExpiredCode', 'NetworkOrServiceError'] as const) {
    it(`${state}: the six boxes are invalid, with no shared ring and a visible focus ring`, () => {
      render(<EmailVerificationCodeScreen state={state} />)
      const boxes = codeBoxes()
      expect(boxes).toHaveLength(6)
      for (const box of boxes) {
        expect(box.getAttribute('aria-invalid')).toBe('true')
        const classes = classesOf(box)
        expect(classes).toContain('aria-invalid:ring-0')
        expect(classes).not.toContain('aria-invalid:ring-3')
        expect(classes).toContain('focus-visible:ring-2')
        expect(classes).toContain('focus-visible:aria-invalid:ring-2')
        expect(classes).toContain('focus-visible:aria-invalid:ring-ring/50')
      }
    })
  }

  it('a box that is not invalid is not marked invalid and keeps the focus ring', () => {
    render(<EmailVerificationCodeScreen state="CodeFocused" />)
    const boxes = codeBoxes()
    expect(boxes).toHaveLength(6)
    for (const box of boxes) {
      expect(box.getAttribute('aria-invalid')).toBeNull()
      expect(classesOf(box)).toContain('focus-visible:ring-2')
    }
  })
})
