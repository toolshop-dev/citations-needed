import { readFileSync } from 'node:fs'
import type { FC } from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { composeStories, setProjectAnnotations } from '@storybook/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as previewModule from '../../../.storybook/preview'
import penStates from './pen-states.json'

setProjectAnnotations([previewModule.default])

type PenState = { flow: string; state: string; heading: string; texts: string[] }

// Export name for a pen state: "Forgot password link focused" -> "ForgotPasswordLinkFocused".
export const exportName = (state: string) =>
  state
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('')

// The story file that owns each pen flow. "Password set" is the success frame of "Set a new password".
const FLOW_FILE: Record<string, string> = {
  'Sign in': 'sign-in',
  'Forgot password': 'forgot-password',
  'Check your email': 'check-your-email',
  'Set a new password': 'set-new-password',
  'Password set': 'set-new-password',
  'Email verification code': 'email-verification-code',
  'Signed out': 'signed-out',
  'Account not available': 'account-not-available',
  'Service unavailable': 'service-unavailable',
}

const pen = penStates as PenState[]

const EXPECTED: Record<string, string[]> = {}
for (const row of pen) {
  const rel = `${FLOW_FILE[row.flow]}.stories.tsx`
  ;(EXPECTED[rel] ??= []).push(exportName(row.state))
}

// Stories the pen does not draw (#74). They are left out of every comparison with the pen (pen-states.json and the
// EXPECTED list above), and are checked by the same mount, phone-width and focus-ring tests as the pen states.
const NOT_IN_PEN: Record<string, string[]> = { 'email-verification-code.stories.tsx': ['ResendFailed'] }
const isNotInPen = (rel: string, exportKey: string) =>
  (NOT_IN_PEN[rel] ?? []).some((name) => exportKey === name || exportKey === `${name}Phone`)
const ALL_STORIES: Record<string, string[]> = { ...EXPECTED }
for (const [rel, names] of Object.entries(NOT_IN_PEN)) ALL_STORIES[rel] = [...(ALL_STORIES[rel] ?? []), ...names]

const modules = import.meta.glob<Record<string, unknown>>('./*.stories.tsx', { eager: true })
const moduleFor = (rel: string) => {
  const key = Object.keys(modules).find((k) => k.endsWith(`/${rel}`))
  if (!key) throw new Error(`missing story file ${rel}`)
  return modules[key]
}

afterEach(() => cleanup())

type ComposedStory = FC & { args: Record<string, unknown>; parameters?: { layout?: string; viewport?: { defaultViewport?: string } } }

function storyFor(rel: string, name: string): ComposedStory {
  const composed = composeStories(moduleFor(rel) as Parameters<typeof composeStories>[0]) as unknown as Record<string, ComposedStory>
  return composed[name]
}

describe('criterion 1: eight flow story files export the 48 pen states, each with a Phone export', () => {
  it('has the eight flow story files', () => {
    expect(Object.keys(EXPECTED).sort()).toHaveLength(8)
    const files = Object.keys(modules).map((k) => k.split('/').pop())
    for (const rel of Object.keys(EXPECTED)) expect(files).toContain(rel)
  })

  it('covers all 48 pen states', () => {
    expect(pen).toHaveLength(48)
    expect(Object.values(EXPECTED).flat()).toHaveLength(48)
  })

  for (const [rel, names] of Object.entries(EXPECTED)) {
    it(`${rel} exports each state and its Phone variant`, () => {
      const exported = Object.keys(moduleFor(rel)).filter((k) => k !== 'default' && !isNotInPen(rel, k)).sort()
      expect(exported).toEqual(names.flatMap((n) => [n, `${n}Phone`]).sort())
    })
  }
})

describe('criterion 2: each Phone export runs at the 390 px viewport', () => {
  for (const [rel, names] of Object.entries(ALL_STORIES)) {
    for (const name of names) {
      it(`${rel} > ${name}Phone sets phone390`, () => {
        expect(storyFor(rel, `${name}Phone`).parameters?.viewport?.defaultViewport).toBe('phone390')
      })
    }
  }
})

describe('criterion 3: every story mounts without throwing or console errors', () => {
  for (const [rel, names] of Object.entries(ALL_STORIES)) {
    for (const name of names.flatMap((n) => [n, `${n}Phone`])) {
      it(`${rel} > ${name}`, () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
        try {
          const Story = storyFor(rel, name)
          expect(() => render(<Story />)).not.toThrow()
          expect(errorSpy).not.toHaveBeenCalled()
        } finally {
          errorSpy.mockRestore()
        }
      })
    }
  }
})

describe('criterion 4: each state renders the pen heading and body copy', () => {
  for (const row of pen) {
    it(`${row.flow} > ${row.state}`, () => {
      const rel = `${FLOW_FILE[row.flow]}.stories.tsx`
      const Story = storyFor(rel, exportName(row.state))
      const { container } = render(<Story />)
      const heading = screen.getByRole('heading', { level: 1 })
      expect(heading.textContent).toBe(row.heading)
      const text = container.textContent ?? ''
      for (const t of row.texts) expect(text, t).toContain(t)
    })
  }
})

describe('criterion 6: interaction states', () => {
  it('SignInButtonPressed and SignInButtonDisabled exist and render the sign-in button', () => {
    const rel = 'auth-controls.stories.tsx'
    for (const name of ['SignInButtonPressed', 'SignInButtonDisabled']) {
      const Story = storyFor(rel, name)
      const { unmount } = render(<Story />)
      expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy()
      unmount()
    }
    expect(storyFor(rel, 'SignInButtonDisabled').args.disabled).toBe(true)
  })

  it('enabled controls carry the focus-visible ring class', () => {
    const Story = storyFor('sign-in.stories.tsx', 'Empty')
    const { container } = render(<Story />)
    const controls = [...container.querySelectorAll('input, button, a')].filter((el) => !el.hasAttribute('disabled'))
    expect(controls.length).toBeGreaterThan(0)
    for (const el of controls) expect(el.className, el.outerHTML).toContain('focus-visible:')
  })

  const SUBMITTING = [
    ['sign-in.stories.tsx', 'Submitting'],
    ['forgot-password.stories.tsx', 'Submitting'],
    ['set-new-password.stories.tsx', 'Submitting'],
    ['email-verification-code.stories.tsx', 'Submitting'],
  ] as const
  for (const [rel, name] of SUBMITTING) {
    it(`${rel} > ${name} disables the submit control and sets aria-busy`, () => {
      const Story = storyFor(rel, name)
      const { container } = render(<Story />)
      const submit = container.querySelector('button[type="submit"]')
      expect(submit?.hasAttribute('disabled')).toBe(true)
      expect(container.querySelector('[aria-busy="true"]')).not.toBeNull()
    })
  }
})

describe('round 1 finding 1: autoFocus reaches the focusable element', () => {
  it('ForgotPasswordLinkFocused focuses the "Forgot password?" link', () => {
    const Story = storyFor('sign-in.stories.tsx', 'ForgotPasswordLinkFocused')
    render(<Story />)
    const link = screen.getByRole('link', { name: 'Forgot password?' })
    expect(document.activeElement).toBe(link)
  })
})

describe('round 1 finding 3: the submit control has a pressed (active:) style without play()', () => {
  it('SignInButtonPressed carries an active: style on the button', () => {
    const Story = storyFor('auth-controls.stories.tsx', 'SignInButtonPressed')
    render(<Story />)
    const button = screen.getByRole('button', { name: 'Sign in' })
    expect(button.className).toMatch(/(^|\s)active:/)
  })
})

describe('round 1 finding 4: every enabled control uses a 2 px focus-visible ring', () => {
  const ALL: [string, string][] = []
  for (const [rel, names] of Object.entries(ALL_STORIES)) for (const n of names) ALL.push([rel, n])
  for (const [rel, name] of ALL) {
    it(`${rel} > ${name}`, () => {
      const Story = storyFor(rel, name)
      const { container, unmount } = render(<Story />)
      const controls = [...container.querySelectorAll('input, button, a')].filter((el) => !el.hasAttribute('disabled'))
      for (const el of controls) {
        expect(el.className, el.outerHTML).toContain('focus-visible:ring-2')
        expect(el.className, el.outerHTML).not.toContain('focus-visible:ring-3')
      }
      unmount()
    })
  }
})

describe('round 2: the verification code is six boxes in one labelled group', () => {
  const CODE_STATES = [
    'Empty', 'CodeFocused', 'Ready', 'WrongCode', 'ExpiredCode', 'ResendTooSoon',
    'ResendSent', 'Submitting', 'Resending', 'NetworkOrServiceError',
  ]
  const boxesOf = (container: HTMLElement) => {
    const group = screen.getByRole('group', { name: 'Verification code' })
    expect(container.contains(group)).toBe(true)
    return within(group).getAllByRole('textbox')
  }

  for (const name of CODE_STATES) {
    it(`${name} renders six numeric boxes, each named by its digit`, () => {
      const Story = storyFor('email-verification-code.stories.tsx', name)
      const { container } = render(<Story />)
      const boxes = boxesOf(container)
      expect(boxes).toHaveLength(6)
      boxes.forEach((box, i) => {
        expect(box.getAttribute('aria-label')).toBe(`Verification code digit ${i + 1} of 6`)
        expect(box.getAttribute('inputmode')).toBe('numeric')
        expect(box.getAttribute('maxlength')).toBe('1')
      })
      expect(boxes[0].getAttribute('autocomplete')).toBe('one-time-code')
    })
  }

  it('Ready fills the boxes with the pen code 483206', () => {
    const Story = storyFor('email-verification-code.stories.tsx', 'Ready')
    const { container } = render(<Story />)
    expect(boxesOf(container).map((b) => (b as HTMLInputElement).value)).toEqual(['4', '8', '3', '2', '0', '6'])
  })

  it('CodeFocused focuses box 1', () => {
    const Story = storyFor('email-verification-code.stories.tsx', 'CodeFocused')
    const { container } = render(<Story />)
    expect(document.activeElement).toBe(boxesOf(container)[0])
  })
})

describe('six-box fix round 1: entry behaviour', () => {
  const codeStory = () => storyFor('email-verification-code.stories.tsx', 'Empty')
  const boxes = () => within(screen.getByRole('group', { name: 'Verification code' })).getAllByRole('textbox') as HTMLInputElement[]
  const values = () => boxes().map((b) => b.value)

  it('pasting 123456 into box 1 fills all six boxes in order', () => {
    const Story = codeStory()
    render(<Story />)
    fireEvent.paste(boxes()[0], { clipboardData: { getData: () => '123456' } })
    expect(values()).toEqual(['1', '2', '3', '4', '5', '6'])
  })

  it('typing a digit moves focus to the next box', () => {
    const Story = codeStory()
    render(<Story />)
    fireEvent.change(boxes()[0], { target: { value: '7' } })
    expect(values()[0]).toBe('7')
    expect(document.activeElement).toBe(boxes()[1])
  })

  it('typing a digit into the last box keeps focus there', () => {
    const Story = codeStory()
    render(<Story />)
    boxes()[5].focus()
    fireEvent.change(boxes()[5], { target: { value: '9' } })
    expect(document.activeElement).toBe(boxes()[5])
  })

  it('Backspace on an empty box moves focus to the previous box', () => {
    const Story = codeStory()
    render(<Story />)
    boxes()[1].focus()
    fireEvent.keyDown(boxes()[1], { key: 'Backspace' })
    expect(document.activeElement).toBe(boxes()[0])
  })

  it('a letter typed into a box does not appear', () => {
    const Story = codeStory()
    render(<Story />)
    fireEvent.change(boxes()[0], { target: { value: 'a' } })
    expect(values()[0]).toBe('')
  })
})

describe('six-box fix round 1: pen fidelity', () => {
  const groupOf = (name: string) => {
    const Story = storyFor('email-verification-code.stories.tsx', name)
    render(<Story />)
    return within(screen.getByRole('group', { name: 'Verification code' })).getAllByRole('textbox') as HTMLInputElement[]
  }

  it('CodeFocused: box 1 has the accent border, the other five the rule border', () => {
    const boxes = groupOf('CodeFocused')
    expect(boxes[0].className).toContain('border-parchment-accent')
    for (const b of boxes.slice(1)) expect(b.className).toContain('border-parchment-rule')
  })

  it('NetworkOrServiceError: all six boxes have the destructive-ink border', () => {
    for (const b of groupOf('NetworkOrServiceError')) expect(b.className).toContain('border-parchment-destructive-ink')
  })

  for (const name of ['Submitting', 'Resending']) {
    it(`${name}: all six boxes have the secondary-paper fill`, () => {
      for (const b of groupOf(name)) expect(b.className).toContain('bg-parchment-secondary-paper')
    })
  }

  it('the label and the boxes are separated by a 5 px gap', () => {
    const boxes = groupOf('Empty')
    expect(screen.getByRole('group', { name: 'Verification code' }).className).toContain('gap-[5px]')
    expect(boxes.length).toBe(6)
  })
})

describe('six-box fix round 1: ids are unique per instance', () => {
  it('two code groups in one page have unique ids and their own labels', () => {
    const Story = storyFor('email-verification-code.stories.tsx', 'WrongCode')
    render(
      <>
        <Story />
        <Story />
      </>,
    )
    const groups = screen.getAllByRole('group', { name: 'Verification code' })
    expect(groups).toHaveLength(2)
    const ids = [...document.querySelectorAll('[id]')].map((el) => el.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('fix round 2, item 1: wrong and expired codes draw all six boxes in destructive ink', () => {
  for (const name of ['WrongCode', 'ExpiredCode', 'NetworkOrServiceError']) {
    for (const variant of [name, `${name}Phone`]) {
      it(`${variant}: all six boxes have the destructive-ink border`, () => {
        const Story = storyFor('email-verification-code.stories.tsx', variant)
        render(<Story />)
        const boxes = within(screen.getByRole('group', { name: 'Verification code' })).getAllByRole('textbox')
        expect(boxes).toHaveLength(6)
        for (const b of boxes) expect(b.className).toContain('border-parchment-destructive-ink')
      })
    }
  }
})

describe('fix round 2, item 2: the phone column is 354 px and centred', () => {
  const shell = readFileSync(`${process.cwd()}/src/components/auth/auth-shell.tsx`, 'utf8')
  it('the content column is 354 px wide, matching the pen 390 frame', () => {
    expect(shell).toContain('max-w-[354px]')
  })
  it('the page padding leaves 18 px each side at 390 px, so the column is centred', () => {
    expect(shell).toContain('px-[18px]')
  })
  for (const [rel, names] of Object.entries(ALL_STORIES)) {
    for (const name of names) {
      it(`${rel} > ${name}Phone uses the fullscreen layout, so the body padding does not shift it`, () => {
        expect(storyFor(rel, `${name}Phone`).parameters?.layout).toBe('fullscreen')
      })
    }
  }
})

describe('fix round 2, item 3: the verify button is disabled where the pen draws it pale', () => {
  const PALE = ['Empty', 'CodeFocused', 'ExpiredCode', 'ResendTooSoon', 'ResendSent', 'Resending']
  const ENABLED = ['Ready', 'WrongCode', 'NetworkOrServiceError']
  const submitDisabled = (name: string) => {
    const Story = storyFor('email-verification-code.stories.tsx', name)
    const { container, unmount } = render(<Story />)
    const submit = container.querySelector('button[type="submit"]') as HTMLButtonElement
    const disabled = submit.disabled
    unmount()
    return disabled
  }
  for (const name of PALE) {
    it(`${name}: the verify button is disabled`, () => expect(submitDisabled(name)).toBe(true))
  }
  for (const name of ENABLED) {
    it(`${name}: the verify button is enabled`, () => expect(submitDisabled(name)).toBe(false))
  }
})

describe('fix round 2, item 4: the disabled sign-in button renders disabled', () => {
  it('SignInButtonDisabled renders a disabled button', () => {
    const Story = storyFor('auth-controls.stories.tsx', 'SignInButtonDisabled')
    render(<Story />)
    expect((screen.getByRole('button', { name: 'Sign in' }) as HTMLButtonElement).disabled).toBe(true)
  })
  it('the default sign-in button renders enabled', () => {
    const Story = storyFor('auth-controls.stories.tsx', 'SignInButtonPressed')
    render(<Story />)
    expect((screen.getByRole('button', { name: 'Sign in' }) as HTMLButtonElement).disabled).toBe(false)
  })
})

// Renders a verification-code story by state name, for the round-3 tests.
const renderStory = (name: string) => {
  const Story = storyFor('email-verification-code.stories.tsx', name)
  return render(<Story />)
}

describe('fix round 3, item 1: verify follows the code value', () => {
  const boxes = () => within(screen.getByRole('group', { name: 'Verification code' })).getAllByRole('textbox') as HTMLInputElement[]
  const verify = () => screen.getByRole('button', { name: /^Verify/ }) as HTMLButtonElement
  const typeDigits = (digits: string) => digits.split('').forEach((d, i) => fireEvent.change(boxes()[i], { target: { value: d } }))
  const clearAll = () => boxes().forEach((b) => fireEvent.change(b, { target: { value: '' } }))

  it('(a) Empty: typing six digits enables Verify', () => {
    renderStory('Empty')
    expect(verify().disabled).toBe(true)
    typeDigits('123456')
    expect(verify().disabled).toBe(false)
  })

  it('(b) WrongCode with the boxes cleared: Verify is disabled', () => {
    renderStory('WrongCode')
    clearAll()
    expect(verify().disabled).toBe(true)
  })

  it('(c) NetworkOrServiceError: one digit disables Verify, six digits enable it', () => {
    renderStory('NetworkOrServiceError')
    for (const b of boxes().slice(1)) fireEvent.change(b, { target: { value: '' } })
    expect(verify().disabled).toBe(true)
    typeDigits('483206')
    expect(verify().disabled).toBe(false)
  })

  it('(d) Submitting and Resending: Verify is disabled whatever the boxes hold', () => {
    for (const name of ['Submitting', 'Resending']) {
      const { unmount } = renderStory(name)
      typeDigits('123456')
      expect(verify().disabled, name).toBe(true)
      unmount()
    }
  })
})

describe('fix round 3, item 2: the Submitting label', () => {
  it('the Submitting story shows "Verifying…" on the button', () => {
    renderStory('Submitting')
    expect(screen.getByRole('button', { name: 'Verifying…' })).toBeTruthy()
  })
})

describe('fix round 3, item 3: a filled box takes one digit', () => {
  it('every box has maxLength 1 and a single digit replaces a filled box', () => {
    renderStory('Ready')
    const boxes = within(screen.getByRole('group', { name: 'Verification code' })).getAllByRole('textbox') as HTMLInputElement[]
    for (const b of boxes) expect(b.getAttribute('maxlength')).toBe('1')
    fireEvent.change(boxes[0], { target: { value: '9' } })
    expect(boxes[0].value).toBe('9')
    expect(document.activeElement).toBe(boxes[1])
  })
})

describe('ResendFailed (not in the pen; #74): an alert plus a retry control', () => {
  for (const variant of ['ResendFailed', 'ResendFailedPhone']) {
    it(`${variant} shows the alert and an enabled Resend code control`, () => {
      renderStory(variant)
      expect(screen.getByRole('alert').textContent).toBe('We could not send a new code. Try again.')
      const resend = screen.getByRole('button', { name: 'Resend code' }) as HTMLButtonElement
      expect(resend.disabled).toBe(false)
    })
  }

  it('ResendFailed keeps the six code boxes, empty, with Verify disabled until all six are typed', () => {
    renderStory('ResendFailed')
    const boxes = within(screen.getByRole('group', { name: 'Verification code' })).getAllByRole('textbox') as HTMLInputElement[]
    expect(boxes.map((b) => b.value)).toEqual(['', '', '', '', '', ''])
    expect((screen.getByRole('button', { name: /^Verify/ }) as HTMLButtonElement).disabled).toBe(true)
  })
})
