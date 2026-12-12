import type { Meta, StoryObj } from '@storybook/react'
import { userEvent } from 'storybook/test'
import { AuthSubmit } from './auth-shell'

// Pressed and disabled states of the auth submit control. The pen has no auth frame for them, so they
// come from the Button primitive (its Pressed and Disabled styles); see the issue #76 plan.
const meta = {
  title: 'Auth/Controls',
  component: AuthSubmit,
  args: { children: 'Sign in' },
} satisfies Meta<typeof AuthSubmit>

export default meta
type Story = StoryObj<typeof meta>

export const SignInButtonPressed: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.pointer({ keys: '[MouseLeft>]', target: canvasElement.querySelector('button') as HTMLElement })
  },
}
export const SignInButtonDisabled: Story = { args: { disabled: true } }
